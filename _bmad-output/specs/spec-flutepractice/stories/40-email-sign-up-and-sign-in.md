---
title: 'Email sign-up and sign-in'
type: 'feature'
created: '2026-12-22'
status: 'in-progress'
baseline_commit: 'f282b7a8e0c3a44577bba6ca22f141ebb0300d3f'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-3-context.md'
  - '{project-root}/_bmad-output/planning-artifacts/ux-designs/ux-FlutePractice-2026-11-17/mockups/key-auth.html'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Gió Trúc has no accounts, so nothing later in the online phase (server library, upload, editor, Community) can tell who the learner is or invite a guest to sign in (CAP-15).

**Approach:** Mount Better Auth on the API with email+password, mandatory verification, reset and sign-out (AD-17). On the web, add `app/auth` (session store), the `#/signin`, `#/signup` and `#/reset` screens, the top-bar account control, a Settings account section, and one guard that opens the guest sign-in prompt.

## Boundaries & Constraints

**Always:**
- Cookie sessions in Postgres: httpOnly, Secure, SameSite=Lax, 30 days, rolling. No token in JS or browser storage. `trustedOrigins` is `[PUBLIC_ORIGIN]`.
- An email must be verified before the first sign-in. Sign-up, resend and reset never reveal whether an account exists, by body, status or mail-send timing. An already registered address gets a "you already have an account" mail instead.
- Password: 8 to 128 characters, rule shown before typing. A reset revokes every session, marks the email verified, and signs the learner in.
- Callbacks must match `^/#/[a-z0-9/_-]*$`; anything else becomes `/#/library`. Mail links use `PUBLIC_ORIGIN` only.
- Every non-GET `/api/*` request whose `Origin` is not `PUBLIC_ORIGIN` is refused. Auth errors reach the client as `{ code: ErrorCode }`, with no display text.
- Rate limits are per client IP, on in every environment. A client cannot choose its own IP through a header.
- Mail goes through one `Mailer` port, in the app's current language (vi default). Logs never hold passwords, cookies, tokens, mail bodies or mail links.
- Guest prompt: an action-named dialog, never an error or a disabled control. After sign-in the learner returns to the same route; the action is not replayed.
- Only sign-in and sign-out change `lastSignedIn` and the epoch's `userId`; other tabs then reload. A failed session check at boot never blocks the app or signs the learner out.
- Decision (human, 2026-12-22): until story 42, a signed-in learner's songs, runs and settings stay in this browser's IndexedDB through the existing `guest` adapters. Two accounts on one browser see the same rows until then.
- Decision (human, 2026-12-22): from this story, guests' runs are not saved. Results says "Kết quả lần này không được lưu." with "Đăng ký để lưu bài và lần luyện", and shows no first-run or best verdict. History a guest already has stays visible.
- "Signed in" for import and saving means a confirmed session, or a `lastSignedIn` device whose session check has not answered yet.
- UI follows key-auth.html and the "Online-phase" sections of EXPERIENCE.md and DESIGN.md, which win over the mock. Catalog strings in vi and en.

**Never:**
- No Google button or provider (story 41), "Thêm bài" menu (46), Cộng đồng tab or "Bài đã đăng" (47), remote adapter (42), or upload and its progress card (43).
- No account deletion, email change, avatar image, telemetry, or third-party request such as a breached-password check.
- Existing guest rows in IndexedDB are not deleted, moved or hidden.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Sign up | new email, valid form | "Kiểm tra email" with the address and a 60 s resend cooldown; one mail | — |
| Known email | sign up with an existing email | same screen and response; the owner gets the "already have an account" mail | — |
| Verify | link from the mail | `#/signin` with "Email đã được xác nhận." | expired or bad link: "Link đã hết hạn." with "Gửi link mới" |
| Sign in | verified, right password | session cookie; avatar shown; back to the starting route | wrong email or password: "Email hoặc mật khẩu chưa đúng."; focus on email |
| Unverified | right password | "Email chưa được xác nhận." with "Gửi lại email" | — |
| Reset | any email | "Nếu email này có tài khoản, mình đã gửi link đặt lại." | used or expired token: "Link đã hết hạn." |
| Too many tries | over the limit | 429 `auth.rateLimited`: "Thử lại sau ít phút nhé." | — |
| Foreign origin | POST with another or no `Origin` | 403, nothing changes | — |
| Guest import | guest uses any import entry point or drops a file | prompt "Đăng nhập để lưu bài" | — |
| Guest run | guest finishes a run | Results with the not-saved line and the sign-up offer; no session row written | — |
| Signed-in run | signed-in learner finishes a run | saved and shown in history, as today | save error as today |
| Sign out | from any screen | Library as a guest, toast "Đã đăng xuất." | offline: stays signed in, says why |
| Session gone | server reports no session on a `lastSignedIn` device | guest, toast "Phiên đăng nhập đã hết — đăng nhập lại để lưu." | network failure: keep state, retry when online |

</frozen-after-approval>

## Code Map

**Server**
- `server/src/app.ts` -- `buildApp`: JSON-only and 64 KB hooks, `no-store`, log redaction. `trustProxy: true` trusts any client; restrict it to loopback and private ranges. Add the Origin hook and auth routes here.
- `server/src/config.ts` -- add `AUTH_SECRET` (min 32 chars), `SMTP_URL`, `MAIL_FROM`; errors name the variable. Mirror in `compose.yaml` (dev-only defaults), `.env.example`, and `CONFIG_VARIABLES` / `defaultBundleEnv` in `server/test/integration/harness.ts`.
- `server/src/db/schema.ts` (empty), `drizzle/` -- user, session, account, verification with UUID ids, `timestamptz`, `ON DELETE CASCADE`; generate with `db:generate`. Never edit `0000_baseline.sql`. Omit the user `image`.
- `server/src/db/seed.ts` -- promises a verified dev account; keep it idempotent.
- `server/src/start.ts`, `main.ts` -- injected wiring; `start.test.ts` pins the order.
- Better Auth 1.7.30, read from its package:
  - It rejects a relative callback containing `#`, so pass absolute `PUBLIC_ORIGIN` URLs after our regex check.
  - It adds `?error=` before the hash, so the web reads `location.search` and then clears it.
  - Its reset link puts the token in a server URL; build `/#/reset?token=…` from the `token` argument instead.
  - `resetPassword` neither signs in nor verifies the email; use `onPasswordReset` and `revokeSessionsOnPasswordReset`.
  - It awaits the mail callback, which leaks timing: send without awaiting and log failures by code.
  - Its rate limiter is off outside production and reads the IP from a header: enable it and set that header from `request.ip`.

**Web**
- `src/core/errors.ts`, new `src/core/api/auth.ts` -- error codes (vi/en catalog test), paths and payload types shared with the server.
- `src/adapters/` -- new `auth/` fetch client returning `Result`; `adapters/remote` is lint-locked to `app/data`. No Better Auth client library (250 KB initial-JS limit). A non-JSON 200 (static hosting without an API) counts as a failed check.
- `src/app/data/index.ts`, `mode.ts` -- `data.switchMode(mode, userId)` already bumps the epoch and posts to other tabs. Boot must not post.
- `src/app/router/routes.ts` -- `ROUTES`, `LAYOUTS` (`setup` is the lockup-only bar). `useFirstRunRedirect` affects Library only.
- `src/App.tsx` -- `loaders`, `NAV_SECTION`, `canImport`, `openImport`, `DropZone`.
- Import entry points: `App.tsx`, `LibraryScreen.tsx:96,289`, `SongScreen.tsx:248`, all through `library-store.openImport`. Guard once there, not per caller.
- `src/ui/AppTopBar.tsx` (account slot), `Menu.tsx`, `Dialog.tsx`, `src/features/settings/SettingsScreen.tsx` (`SECTIONS`) -- extend. No text-field component exists yet.
- `src/app/practice/save-run.ts`, `ResultsSheet.tsx:254`, `PracticeHistory.tsx` -- gate saving on signed-in inside `createRunSaver` (injected), and tell Results why nothing was saved. `unknown` mode keeps its in-memory saving. `wait-mode.test.tsx:358` and `results-sheet.test.tsx:236` assert the saved line.
- `vite.config.ts` -- the dev proxy must rewrite its own `Origin` to `PUBLIC_ORIGIN`, and no other.
- `e2e/signoff.spec.ts:127` opens import as a guest; it needs a stubbed session.

## Tasks & Acceptance

**Execution:**
- [x] `server/src/{config,app}.ts`, `compose.yaml`, `.env.example`, `vite.config.ts` -- config, trusted proxies, Origin hook, dev proxy -- AD-22, AD-24.
- [x] `server/src/db/schema.ts`, `server/drizzle/`, `server/src/db/seed.ts` -- auth tables, migration, dev account -- AD-23.
- [x] `server/src/mail/` -- `Mailer` port, SMTP adapter (`nodemailer`), vi/en templates (verify, reset, already registered).
- [x] `server/src/auth/`, `server/src/routes/auth.ts` -- Better Auth setup, callback check, error mapping, rate limits -- AD-17.
- [x] `src/core/`, `src/adapters/auth/`, `src/app/auth/` -- contract, client, session store, guard and prompt state.
- [x] `src/features/auth/`, `src/ui/`, `src/App.tsx`, `src/app/router/` -- screens, fields, prompt, account control and menu.
- [x] `src/features/settings/AccountCard.tsx` -- edit display name, read-only email, change password, sign out.
- [x] `src/app/stores/library-store.ts`, Library guest empty state -- import guard.
- [x] `src/app/practice/`, `src/features/song/ResultsSheet.tsx`, `docs/success-signal-checklist.md` -- guest runs not saved -- CAP-10.
- [x] Unit tests beside each module; `server/test/integration/auth.test.ts` against real Postgres and an in-test SMTP sink -- every server matrix row.
- [x] `e2e/auth.spec.ts` (stubbed API); `e2e/stack/auth.spec.ts` run by the CI `images` job against compose and Mailpit.
- [x] `README.md` -- accounts, dev login, mail inbox.

**Acceptance Criteria:**
- Given the compose stack, when a visitor signs up, opens the Mailpit link and signs in, then a reload still shows them signed in.
- Given a reset link, when a new password is set, then the learner is signed in, the old password fails and other sessions are gone.
- Given a guest, when they use the Tuner, Nhạc lý and starter songs, then no prompt appears.
- Given a keyboard or screen-reader user, when a form fails, then focus moves to the first invalid field and its error is linked with `aria-describedby`.
- Given a restarted API, then migrations and the seed run without duplicates.

## Implementation Notes

- A ticked task means the code is written, not verified. Execution was stopped on request before the Verification commands were run as a whole, so all four still have to be run. The Playwright specs have never run.
- When the server reports no session, `lastSignedIn` is cleared too; otherwise the "Phiên đăng nhập đã hết" toast would return on every start. A boot check that confirms a session does not set it.
- Changing the password signs out the learner's other devices.
- A verification link lands on `/?auth=<verified|expired|rateLimited|failed>#/signin`; the web reads the result once and clears it.
- Rate limits per client IP: sign-in and sign-up 10 per 5 minutes, resend and reset request 5, reset and change password 10, verification links 30.
- Better Auth runs with `validateSchema: false`, because the user table leaves out `image`.
- `e2e/success-signal.spec.ts` and its manual checklist now run as a guest: runs are reported as not saved and the history stays empty.

## Spec Change Log

## Review Triage Log

## Design Notes

- `#/signin` shows "Email đã được xác nhận." in the browser where the link was opened. EXPERIENCE Flow 5 opens it on a phone and expects the laptop tab to notice; the laptop's "Kiểm tra email" screen gets a "Đăng nhập" link instead, because polling would need a pre-sign-in status endpoint that reveals account state.
- Rate-limit counters live in memory: there is one API instance, and a restart clearing them is acceptable until hosting is decided.
- "Nhập bài" keeps its label until story 46 adds the second menu entry.

## Verification

**Commands** (independent; run in parallel):
- `npm run check` -- expected: pass
- `npm run server:check` -- expected: pass
- `TEST_DATABASE_URL=<throwaway> npm run server:integration` -- expected: pass (PGlite socket locally; Postgres in CI)
- `npm run e2e` -- expected: pass

**Manual checks:**
- Docker is not installed on this machine, so the compose and Mailpit run is verified only by the CI `images` job.
