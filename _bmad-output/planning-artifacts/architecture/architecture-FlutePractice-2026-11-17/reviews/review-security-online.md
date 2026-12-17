---
type: architecture-review
lens: security-and-privacy
target: ../ARCHITECTURE-SPINE.md (online phase: AD-16..AD-24)
date: '2026-12-17'
---

# Security & Privacy Review — Online Phase

**Verdict:** The direction is sound (same origin, httpOnly cookies, server-owned data, NetworkOnly `/api`, plain-text comments, no third parties), but the spine leaves several trust boundaries undefined. The biggest gaps are untrusted MusicXML reaching every visitor through the public Community page, OAuth return and account-linking rules, CSRF coverage of the non-auth API, the missing CSP, and quotas. None is critical while nothing is deployed. Eight are **High** and should become AD rules before the online stories start.

Severity reflects impact once the app is publicly reachable. "AD now" means add or amend a rule in the spine. "Deferred" means add it to Deferred / Open with a named trigger.

## Summary

| # | Finding | Sev | Placement |
| --- | --- | --- | --- |
| S1 | Untrusted MusicXML is stored and served to everyone; no server-side canonicalisation | High | AD now (amend AD-5/AD-16, new AD-25) |
| S2 | No Content-Security-Policy or security headers at Caddy | High | AD now (amend AD-24) |
| S3 | CSRF: "Better Auth's origin check" does not cover Fastify `/api/v1` routes | High | AD now (amend AD-22) |
| S4 | OAuth return "into the hash route": open-redirect and callbackURL rules undefined | High | AD now (amend AD-17) |
| S5 | Google ↔ email/password account linking (pre-account-takeover) | High | AD now (amend AD-17) |
| S6 | No quotas or rate limits beyond auth; revisions are unbounded at 5 MB each | High | AD now (amend AD-22) |
| S7 | Public projection of users undefined (author emails/IDs leaking into posts and comments) | High | AD now (amend AD-21) |
| S8 | Children / PDPD: minimum age, consent, deletion, export, breach notice | High | Deferred, but a **launch gate** plus data minimisation now |
| S9 | IDOR detail: publish, save, revisions and comment delete need explicit checks; 404 vs 403 | Medium | AD now (amend AD-16/AD-21) |
| S10 | Proxy trust / client IP for rate limits behind Caddy | Medium | AD now (amend AD-24) |
| S11 | Service worker navigation fallback can intercept `/api/auth/*`; no `Cache-Control: no-store` | Medium | AD now (amend AD-10) |
| S12 | Account enumeration on sign-up, sign-in and reset | Medium | AD now (amend AD-17) |
| S13 | Session lifecycle: expiry, revocation on password reset, sign-out-all | Medium | AD now (amend AD-17) |
| S14 | `BETTER_AUTH_URL`/Secure cookie across local HTTPS, Vite dev and production; Host-header links in mail | Medium | AD now (amend AD-24) |
| S15 | Secrets and container hardening (default secrets, exposed DB port, root containers) | Medium | AD now (amend AD-24) |
| S16 | Logging PII: Fastify default serializers, IPs, comment text, log retention | Medium | AD now (amend Logging convention) |
| S17 | Data retention: unverified accounts, expired sessions/tokens, revisions, logs | Medium | Deferred (with S8) |
| S18 | Comment text hygiene: bidi/zero-width characters, no auto-linking, lint ban on raw HTML | Low | AD now (one line in AD-21) |
| S19 | Password policy; breach-check plugins would violate AD-10 | Low | AD now (one line in AD-17) |
| S20 | Moderation tooling is deferred, but public UGC with minors needs at least a takedown path | Low | Deferred (tie to S8 gate) |

Counts: High 8, Medium 9, Low 3. No Critical.

---

## High

### S1 — Untrusted MusicXML is stored and rendered for every visitor

**Gap.** AD-5 says songs are stored as "normalised" MusicXML, and AD-16 says writes are validated with `core/schemas`, but nothing says the **server** parses or canonicalises MusicXML. A client can bypass the web app and `PUT` arbitrary XML as a score revision, then publish it. AD-21 serves that snapshot to every guest. Attack surface:
- **XXE / entity expansion ("billion laughs"):** `core/` must parse XML in Node as well as the browser. AD-1 forbids DOM in core, so core needs a pure-TS XML parser, and its DTD/entity behaviour is undecided.
- **Zip bombs:** `.mxl` is unzipped client-side (`adapters/score/mxl-unzip.ts`). A 5 MB archive can expand to GBs and freeze or crash the tab. There is no cap on uncompressed size, entry count or ratio, and `META-INF/container.xml` can point to arbitrary paths.
- **Huge documents:** 5 MB of uncompressed XML can still mean 100k+ notes, deep nesting or very long text nodes. That stalls OSMD, the ExpectedNote parser and the server validator, which is a DoS against the Community page.
- **Script via text:** credits, titles, `<words>`, lyrics and part names are rendered by OSMD/VexFlow into SVG. They are normally set as text nodes, but neither the spine nor a test asserts that. Elements such as `<link>` and `<bookmark>`, and attributes such as `xlink:href`, exist in MusicXML.

**Proposed rule (new AD-25 "Untrusted score input", referenced from AD-5, AD-16 and AD-21):**
> Every MusicXML write (import, revision, publish, `/import`) is re-parsed on the server by `core/musicxml` and stored only as the canonical output of `core`'s serializer. DOCTYPE, entities, processing instructions and unknown elements/attributes are dropped or rejected. Limits from `core/limits.ts` are enforced on client and server alike: XML ≤ 5 MB, ≤ N measures / M notes, depth ≤ D, text node ≤ 1 KB. `.mxl` unzip enforces uncompressed total ≤ 10 MB, ≤ 20 entries and ratio ≤ 100:1, and streams with abort. A golden "hostile fixtures" set (XXE, billion-laughs, zip bomb, `<script>` and `javascript:` in credit and lyrics, oversize) must be rejected or neutralised by parser, server and renderer tests.

### S2 — No CSP or security headers

**Gap.** AD-10 promises no third-party scripts, but nothing enforces it. Public user content (S1) plus OSMD SVG means a CSP is the main second line of defence. There is no clickjacking protection, since the sign-in and editor pages can be framed.

**Proposed rule (amend AD-24 / Environments):**
> Caddy sets on every response: `Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self' https://accounts.google.com; frame-ancestors 'none'`, plus `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `Permissions-Policy: microphone=(self)`, and `HSTS` in production. An e2e test asserts the header set. Loosen `style-src` only if OSMD requires it, and document why.

### S3 — CSRF coverage of `/api/v1`

**Gap.** AD-22 relies on "Better Auth's origin check", but that check protects Better Auth's own routes at `/api/auth/*`, not Fastify routes. SameSite=Lax blocks cross-site POST from forms, and requiring `application/json` blocks simple-form CSRF, but neither covers same-site sub-domain attackers (any `*.example.com` is "same-site"), and Lax still sends cookies on top-level GET navigations.

**Proposed rule (amend AD-22 Safety):**
> One Fastify `onRequest` hook rejects every non-GET/HEAD `/api/v1` request whose `Origin` (or, when absent, `Sec-Fetch-Site`) is not exactly `PUBLIC_ORIGIN` (`auth.forbidden`). GET handlers never mutate state. Better Auth `trustedOrigins` = `[PUBLIC_ORIGIN]` only. Integration tests cover a cross-origin POST, a missing Origin and a text/plain body.

### S4 — OAuth return into a hash route

**Gap.** The fragment is never sent to the server, so "redirects into the hash route the user started from" must travel as Better Auth's `callbackURL` / `errorCallbackURL` / `newUserCallbackURL` parameter. If that value is free-form, `/api/auth/sign-in/social?callbackURL=https://evil` (or `//evil`, `/\evil`, `javascript:`) is an open redirect, which enables phishing on a site children use. Better Auth validates against `trustedOrigins`, but the spine does not pin that down, and the same applies to the email-verification and reset links.

**Proposed rule (amend AD-17 Google return):**
> The client sends `callbackURL` as `/#/<route>` built by `app/router` from a closed route list (core). The server accepts only relative values that match `^/#/[a-z0-9/_-]*$` (anything else → `/#/library`). `trustedOrigins` = `[PUBLIC_ORIGIN]`. The same rule covers verification, reset and error callbacks. Integration tests cover `//evil`, `https://evil`, `/\evil`, `javascript:` and an encoded variant.

### S5 — Account linking between Google and email/password

**Gap.** Classic pre-account-takeover. An attacker registers `victim@gmail.com` with a password; the account stays unverified. The victim later uses "Continue with Google". If Better Auth auto-links to the existing row and marks the email verified, the attacker's password now opens the victim's account. The reverse direction matters too: a Google account linked to a local account whose owner never proved the email.

**Proposed rule (amend AD-17):**
> Google sign-in links to an existing user only when Google reports `email_verified` **and** the existing account's email is already verified. Otherwise, an unverified existing password account is replaced: its credentials are deleted before linking. Linking never sets `emailVerified` on a password credential. `accountLinking.trustedProviders` is `['google']` only under these conditions. Integration tests cover both orders.

### S6 — Quotas and rate limits beyond auth

**Gap.** Only auth routes are rate-limited. The 5 MB body limit applies to **every** route. Each editor save stores a full immutable revision (AD-20), so a script can write 5 MB × unlimited revisions × unlimited scores, plus unlimited comments, reactions, publishes, saves and `/import` batches. That exhausts disk and DB, and lets spammers flood the public page.

**Proposed rule (amend AD-22 Safety):**
> The body limit is 5 MB only on score/revision/import routes and 64 KB elsewhere. Per-user rate limits in `server/src/services` (via a Fastify rate-limit hook keyed on user ID, falling back to IP): writes 60/min, comments 10/min and 200/day, publishes 20/day, saves 50/day. Per-user quotas from `core/limits.ts`: ≤ 500 scores, ≤ 100 revisions per score (oldest unreferenced revisions pruned, never one referenced by a session or post), ≤ 200 MB total. Exceeding one returns `quota.exceeded` / `rate.limited` (i18n'd). Unauthenticated public reads are rate-limited per IP.

### S7 — Public projection of users

**Gap.** Posts and comments are public to guests. The spine never says what identifies an author. The easy implementation joins `user` and returns `email`, `image` (a Google avatar URL, which is also a cross-origin fetch that violates AD-10) or the internal user ID. With children as users, this is a privacy leak.

**Proposed rule (amend AD-21 Access):**
> Public responses carry only `PublicAuthor = { displayName }`, a `core/api` type, and never email, user ID, avatar URL, timestamps of account creation or other rows. Display names are user-chosen, length-capped and default to a non-identifying handle, never the email local part or the Google name. Google profile images are not stored. A contract test asserts that no public response schema contains `email` or `userId`.

### S8 — Children and PDPD (Decree 13/2023)

**Gap.** The spec leaves minimum age, deletion and export open. Decree 13 treats children's data as needing consent from the parent or guardian (and from the child when aged 7 or over), age verification, a processing notice, honouring withdrawal and deletion requests, and breach notification to the authority within 72 h. A public comment and publishing surface for children raises the stakes. The architecture can stay deferred on policy, but some data-model hooks are cheap now and expensive later.

**Proposed placement:** Deferred, with an explicit **gate**: "No public deployment until the PDPD decisions are made". Add these minimisation rules **now** (amend AD-16/AD-23):
> Collect only email, password hash, display name and the `birthYear` or age-band answer needed by the future gate, plus `consentVersion` and `consentAt` columns on `user`. Account deletion is one `DELETE user` that cascades (already AD-23), and a `GET /api/v1/export` in `core/api` is reserved. Community writes (publish, comment) are behind a capability flag the future age/consent decision can switch off for minors.

---

## Medium

- **S9 IDOR specifics (AD now, amend AD-16/AD-21):** Non-owner access to a private score or revision returns **404**, not 403, so IDs can't be probed. Publish verifies that the caller owns `scoreId` and that the revision belongs to it. Save copies only from an existing `Post` snapshot, never from a `scoreId`. Comment delete checks `authorId = session.user`, and unpublish checks post ownership. `/import` re-applies the owner to every nested row. Integration tests: a second user attempts each of these.
- **S10 Proxy trust (AD now, amend AD-24):** Fastify `trustProxy` is set to the Caddy container's network only. Better Auth's `ipAddressHeaders` reads the header Caddy *sets*, not a client-supplied leftmost `X-Forwarded-For`. Otherwise either all users share one IP (a global lockout) or rate limits are spoofable.
- **S11 Service worker (AD now, amend AD-10):** `navigateFallbackDenylist: [/^\/api\//]` keeps the OAuth callback, verification and reset links reaching the server. The API sends `Cache-Control: no-store` on all `/api` responses so the browser HTTP cache on shared or family devices holds no account data. Sign-out clears in-memory stores and the remote adapter state.
- **S12 Enumeration (AD now, amend AD-17):** Sign-up, sign-in and reset return the same response and similar timing whether or not the email exists ("check your email"). Sign-up for an existing email sends a "you already have an account" mail instead of an error.
- **S13 Session lifecycle (AD now, amend AD-17):** Sessions have an absolute expiry (e.g. 30 days) and sliding refresh. A password reset or change revokes all other sessions. Users get "sign out everywhere". Verification and reset tokens are single-use and expire within 1 h.
- **S14 Secure cookie across environments (AD now, amend AD-24):** `BETTER_AUTH_URL`/`PUBLIC_ORIGIN` must be `https://` in every environment, and the API refuses to start otherwise (except in unit tests), so cookies are always `Secure` with the `__Secure-` prefix. Local dev uses Caddy's internal CA on `https://localhost`. The Vite dev server proxies to the same origin, and LAN devices trust the Caddy root. Mail links are built only from `PUBLIC_ORIGIN`, never from the `Host` header.
- **S15 Secrets and containers (AD now, amend AD-24):** `.env.example` has placeholders only. The API refuses to start with a missing, placeholder or short (< 32 bytes) `BETTER_AUTH_SECRET`. The `db` and `mail` ports are not published outside dev. `api` runs as non-root with a read-only root filesystem. The DB user is not the superuser. CI runs a secret scan (e.g. gitleaks) on the repo, not only on images.
- **S16 Logging PII (AD now, amend Logging convention):** The logger redacts `req.headers.cookie`, `authorization` and `set-cookie`, and query strings on `/api/auth/*` (tokens). Request and response bodies (comments, emails) are never logged. User reference by user ID only. IP addresses are logged only by the rate limiter, truncated or with a retention limit. Log retention is defined with S17.
- **S17 Retention (Deferred with S8):** Define and automate purges: unverified accounts after 7 days, expired sessions and tokens daily, deleted posts immediately (already), old unreferenced revisions (S6), logs after 30 days. Add a scheduled job owner in `server/` when decided.

## Low

- **S18 Comment hygiene (AD now, one line in AD-21):** Comments are NFC-normalised. Bidi overrides and zero-width characters are stripped. There is no link auto-detection. Lint bans `dangerouslySetInnerHTML` and `innerHTML` outside `adapters/score`.
- **S19 Password policy (AD now, one line in AD-17):** Better Auth's default hashing (scrypt) is used. Passwords are 10–128 characters. No breach-check plugin that calls an external API (it would violate AD-10); a bundled top-N common-password list is allowed.
- **S20 Takedown path (Deferred, tie to S8):** Before public launch, at least an admin-only "hide post/comment" by DB flag and a contact address on the Community page, even if full moderation stays deferred.

## Already well covered

httpOnly + SameSite cookies with no tokens in JS (AD-17). The server owns ownership scoping and ignores client owner fields (AD-16). Client IDs are rejected across owners (AD-16). Comments are rendered as text only (AD-21). NetworkOnly `/api` and no IndexedDB for signed-in data (AD-8, AD-10). No third-party scripts or telemetry (AD-10). Errors carry codes, never raw text (AD-11, AD-12). Cascade delete supports erasure (AD-23). Diagnostics are never sent (AD-12).
