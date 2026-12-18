# Epic 3 Context: Online phase (accounts, community, editor)

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Turn Gió Trúc from a device-only app into a self-hosted online product without losing its "free first, easy for beginners" guest experience. Signed-in learners keep their songs, history, lesson progress and settings in a server database and see them on every device. Their local guest data uploads on the first sign-in. They can write or edit songs in a MuseScore-style sheet editor, publish them to a public Community, and save, react to and comment on posts. Guests keep the Tuner, Nhạc lý, starter songs, and browsing and practising Community posts. One `docker compose up` runs the whole stack, and CI covers frontend, backend, database integration and image builds.

## Stories

- Story 3.37: Storage ports and data mode
- Story 3.38: Server workspace and Docker stack
- Story 3.39: CI for the full stack
- Story 3.40: Email sign-up and sign-in
- Story 3.41: Google sign-in
- Story 3.42: Account library on the server
- Story 3.43: First sign-in upload
- Story 3.44: Editor core
- Story 3.45: Editor full notation and lyrics
- Story 3.46: Create a song from scratch
- Story 3.47: Community publish, browse and save
- Story 3.48: Reactions and comments
- Story 3.49: Online success-signal end-to-end

## Requirements & Constraints

- **Data location.** Signed-in data lives only in Postgres. There is no IndexedDB copy and no sync. IndexedDB holds guest data plus per-device `DeviceSettings` (mic and tap offsets, hint flags, `lastSignedIn`), which never leave the device. Guests' runs and all runs on community posts are never stored.
- **Offline.** A signed-in learner who starts offline gets the Tuner, lessons and starter songs on an in-memory default profile, and nothing is written anywhere. Starter songs stay precached and open to guests offline.
- **Accounts.** Email and password sign-up requires verification before the first sign-in. Password reset never reveals whether an account exists. Google sign-in is the only third party. Gated actions open a sign-in prompt rather than an error or a disabled control.
- **Upload.** First sign-in moves guest data with nothing lost or duplicated. Local user tables are cleared only after the server confirms every batch.
- **Editor.** Full single-staff notation: notes, rests, durations, dots, tuplets, ties, slurs, accidentals, key, time and tempo changes, repeats and voltas, dynamics, lyrics. It has undo/redo and playback. Each save creates a new revision. Edited and created songs must practise and score with the existing pipeline, and past runs show the revision they were played against.
- **Community.** A post is a snapshot. Republishing replaces it under the same post id. Unpublishing deletes the post with its reactions and comments, and saved copies stay. Public data shows people only as `{userId, displayName}`. Comments are plain text, capped at 1000 characters.
- **Privacy and network.** The app is same-origin only: no analytics, CDN or third-party scripts. Audio never leaves the device. No Google avatar is stored or shown.
- **Ops.** CI builds images but deploys nothing (no CD). Branch protection on `main` requires all CI jobs.
- **Open, do not invent.** The reaction kind (single like or emoji set; build one "Thích" toggle over a closed union), moderation, account deletion, the minimum age and the production mail provider are all undecided.

## Technical Decisions

- **Data mode (AD-8).** Every table has a port in `core/ports`. `adapters/storage` is Dexie and `adapters/remote` is `/api/v1`. `DeviceSettingsRepo` always uses Dexie. Only `app/data` may import adapters (lint). It owns the state machine `unknown → guest | migrating → remote`, with epochs `{mode, userId}`. Stale-epoch operations drop with `auth.sessionChanged`. Sign-out or a user switch aborts runs, flushes and saves, then clears caches. Other tabs reload via `BroadcastChannel`. Dexie v3 adds `DeviceSettings` (moved out of `Settings.device`), adds `revision` to the ExpectedNote key and clears that cache. It needs a migration test.
- **Server ownership (AD-16).** Every row has `ownerId` taken from the session. Rows owned by someone else answer 404, and every referenced UUID must be the caller's (`starter:*` and `post:*` are exempt). Writes are idempotent upserts by `(ownerId, id)`. Writes carry `X-Expected-User`, and the server validates them with the `core/schemas` and `core/api` validators.
- **Auth (AD-17).** Better Auth is mounted at `/api/auth/*` with httpOnly, Secure, SameSite=Lax cookie sessions in Postgres. No tokens reach JS. `trustedOrigins` is `[PUBLIC_ORIGIN]`, and callbacks must match `^/#/[a-z0-9/_-]*$`, otherwise they go to `/#/library`. Google links to an existing account only when both emails are verified. Mail goes through one `Mailer` port (Mailpit in dev). The client session store is `app/auth`. A 401 resets the session to signed-out, and there is one route guard in `app/router`.
- **Upload (AD-18).** Only `app/data/migrate-local` moves guest data. It holds a `navigator.locks` lock, uploads one score per batch, records `meta.migrationTargetUserId` and resumes only for that user. It unions profiles, songs, sessions and results. Lesson progress keeps whichever is further along, and the account's settings and SongPref rows win. Starters are never uploaded.
- **Editor (AD-19, AD-20).** `core/score-model` defines `EditableScore`: one part, one voice, stable event IDs, pure `apply(score, op)` with `invert(op)`, and over-full bars split with ties. `fromMusicXml`/`toMusicXml` must round-trip the golden fixtures losslessly. Rendering goes through `app/sheet` and OSMD with model IDs as the MusicXML note `id`. The re-render budget is 150 ms on 100 bars. MusicXML lives only in immutable `ScoreRevision` rows. A save is `POST /scores/:id/revisions {revisionId, baseRevision, musicXml}`, where the server assigns the number and a retried `revisionId` does nothing. Score metadata changes only through PATCH.
- **Community (AD-21).** Posts store `sourceScoreId` (unique) and `sourceRevision`. Saving copies the post server-side into a new Score with `savedFromPostId`. There is one reaction per `(postId, userId)`. Reads are public and writes need a session. Lists use cursor pagination, newest first. Practice uses an in-memory `post:<id>` score.
- **API (AD-22).** Paths are `/api/v1/*`, typed in `core/api`. The server accepts JSON only (anything else gets 415). Bodies are capped at 64 KB, or 8 MB on score routes. A CSRF `Origin` hook covers non-GET requests. Errors are `{code: ErrorCode}`, and the server never returns display text. Every response is `no-store`, and times are epoch ms. Writes are rate-limited per user and public reads per IP.
- **Untrusted MusicXML (AD-25).** The parser runs behind an `XmlNode` port, using `@xmldom/xmldom` on the server. DOCTYPE, entities and PIs are rejected. Limits live in `core/limits.ts`: 5 MB normalised, and `.mxl` capped at 10 MB unzipped, 20 entries and a 100:1 ratio. The server re-parses every write and stores only normalised output. A hostile fixture set must pass.
- **DB and containers (AD-23, AD-24).** The Drizzle schema is `server/src/db/schema.ts`, including the auth tables. Migrations are forward-only and applied on API start. User tables use `ON DELETE CASCADE`. Compose runs `web` (Caddy with local HTTPS, an `/api` proxy, CSP and security headers), `api` (Node 24, esbuild bundle), `db` (`postgres:18.7-alpine`) and `mail` (Mailpit). The service worker denies `/api/` in its navigate fallback. Config is env-only, with `.env.example` committed.
- **Layout.** The server is split into `server/src/{routes,services,db,auth,mail}`, and routes never query the DB. New stores are `auth`, `community` and `editor`. New routes are `#/community`, `#/post/:id`, `#/editor/new`, `#/editor/:id`, `#/signin`, `#/signup` and `#/reset`. OSMD and Tone load lazily on post and editor routes. Logs must not contain passwords, cookies or MusicXML.

## UX & Interaction Patterns

- **Shell.** A fifth tab, "Cộng đồng". "Nhập bài" becomes the "Thêm bài" menu (Nhập file… / Viết bài mới). The account control is a ghost "Đăng nhập" button for guests, or a 32px initials avatar for signed-in users, greyed when offline. Settings gains a "Tài khoản" section first.
- **Auth.** A 440px centred auth card with Google first. Errors appear inline under the field, never as toasts. "Kiểm tra email" has a resend button with a 60s cooldown. The guest prompt dialog names the action, and the action is not replayed after sign-in. A non-dismissable progress card covers the upload ("Đang chuyển {n} bài…").
- **Community.** Post cards follow the song-card anatomy. The post opens in the Song workspace with a "Bài đăng" panel tab holding the like toggle (optimistic), "Lưu về bài của tôi" and comments (Ctrl+Enter sends, counter from 900). Results on a post say the run was not saved.
- **Editor.** Keyboard-first like MuseScore, with a note-input bar and a palette panel (Ký hiệu · Bài · Phiên bản). Saving is explicit (Ctrl+S, "Đã lưu · bản n") with no autosave and a leave-unsaved confirm. App updates never reload an unsaved editor. Global shortcuts are off inside the editor.
- **Mocks.** `ux-designs/ux-FlutePractice-2026-11-17/mockups/key-auth.html`, `key-community.html` and `key-editor.html`. The EXPERIENCE.md and DESIGN.md "Online-phase" sections win over the mocks. Copy is a draft `[ASSUMPTION]`.

## Cross-Story Dependencies

- **37 comes first.** Its ports and data mode underpin 40–43. Stories 38 and 39 add the stack and CI that every server story needs.
- **40 before 41–48.** 41–48 depend on 40's session store and guard. 42 (remote adapter and API) is required by 43, by editor saves in 44–46, and by 47 and 48.
- **Editor chain.** 44 → 45 → 46. 46 and 47 together feed 49.
- **Gating and checkpoints.** 40, 44 and 47 must not start until their bmad-ux mockups exist. Human checkpoints:
  - 38: compose up on a clean machine
  - 39: branch protection
  - 41: real Google OAuth credentials
  - 44: benchmark and editing feel
  - 49: final sign-off
- **49 depends on all of 37–48.**
