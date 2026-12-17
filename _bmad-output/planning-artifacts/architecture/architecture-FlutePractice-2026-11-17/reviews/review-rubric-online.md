# Rubric + Reconcile Review — ARCHITECTURE-SPINE (online phase, 2026-12-17)

Reviewed: `ARCHITECTURE-SPINE.md` (updated 2026-12-17) against `SPEC.md` (CAP-1..CAP-22), `data-model.md`, spec `.memlog.md` entries of 2026-12-17, and the brownfield code (`src/app/stores`, `src/adapters/storage`, `src/app/storage/boot.ts`, `src/app/practice/save-run.ts`, `src/app/router/first-run.ts`, `src/core/musicxml/xml-node.ts`, `eslint.config.js`, `.github/workflows/ci.yml`).

**Verdict:** Not ready for epics. The online ADs (16–24) are well shaped and mostly enforceable, but two critical gaps (natural-key collisions under AD-16/AD-18, and undefined signed-in offline/boot state) and several high gaps (brownfield contradiction in AD-8, settings split, server-side MusicXML validation, revision idempotency, size limits, HTTP caching) would let stories diverge or break the privacy constraint.

---

## Part 1 — Rubric

### R1. Does it fix the real divergence points for epics/stories?

Mostly yes: one data selector (AD-8), one auth guard (AD-17), one migration owner (AD-18), one score model (AD-19), revision rule (AD-20), API conventions (AD-22), one schema + migrations (AD-23), compose topology (AD-24). Divergence points it misses:

| # | Missed divergence point | Sev |
|---|---|---|
| R1.1 | **Auth state when the session endpoint is unreachable** (signed-in user boots offline). AD-17 reads the session "at start"; if that fails, nothing says whether the app is guest or signed-in. Today `first-run.ts` redirects to `#/setup` when no profiles load, and Setup writes a profile via the guest adapter → a signed-in user's profile lands in IndexedDB (breaks AD-8 signed-in rule and the storage constraint), or the user sees an empty guest library instead of the CAP-14 offline notice. | Critical |
| R1.2 | **What a signed-in offline user practises with.** CAP-14 promises Tuner + starter songs offline; they need the active profile (tông, holes, f_A4) and Settings (naming, gate, language). For signed-in users those live only on the server (CAP-16, AD-8). Stories will each improvise (defaults? last-known? block?). Needs a spine decision, likely a spec ruling. | Critical |
| R1.3 | **Multi-tab auth change.** Tab A signs in; tab B still runs the guest adapter and writes Dexie rows while `migrate-local` is uploading/clearing. No cross-tab signal or lock is specified. | High |
| R1.4 | **Signed-in practice of an unsaved Community post.** AD-21 covers guests only (`post:<postId>`, never persisted). For a signed-in user: is the run saved with `scoreId = post:<id>`, and what does history show after unpublish? | High |
| R1.5 | **Public identity on posts/comments.** No rule on which user fields are public; risk of email leaking in post/comment payloads, and Better Auth's Google `image` URL is cross-origin (would violate AD-10 if rendered). | High |
| R1.6 | **Session expiry / 401 mid-use.** No mapping of 401 to an ErrorCode or to `app/auth` behaviour; "every store reloads on sign-out" mid-practice is unspecified. | Medium |
| R1.7 | **Editor unsaved work.** No local drafts are allowed (no device copy), but no `beforeunload`/route-leave rule; AD-15 only suppresses the update banner. | Medium |
| R1.8 | **Tempo map.** AD-19 allows tempo changes; AD-7 transport converts beats→seconds with one tempo. Spec assumption "later marks scale by the same ratio" isn't bound to transport. | Medium |
| R1.9 | **Guest Results "sign up to save it".** A Google redirect leaves the page; is the just-finished run lost (likely) or held? State it. | Medium |
| R1.10 | **Sign-out leaves an empty guest** (migrate-local cleared profiles) → first-run Setup re-triggers on sign-out. Decide whether that's intended. | Medium |

### R2. Is each AD's Rule enforceable and does it prevent its divergence?

| AD | Finding | Sev |
|---|---|---|
| AD-8 | "Stores, `app/practice` and `app/library` call `app/data`, never an adapter" is not lint-enforced: the layer table lets all of `app/` import `adapters/`. Add a boundaries/no-restricted-imports rule: only `app/data/**` (and `app/storage/boot` if kept) may import `adapters/storage` and `adapters/remote`. | High |
| AD-16 | "Upserts by client-generated ID; an ID under another owner is rejected (`data.conflict`)" is wrong for naturally-keyed tables: `Settings.id = 'settings'`, `LessonProgress.lessonId` (slug), `SongPref.scoreId` (incl. `starter:<slug>`). The second user ever to save settings gets `data.conflict`. | Critical |
| AD-16 / AD-20 | "Replaying a request changes nothing" conflicts with "each editor save creates the next revision" (server-assigned number). A retried save creates a duplicate revision. Needs a client save ID. | High |
| AD-16 | "Every write is validated with `core/schemas` and `core/api` validators" cannot cover MusicXML content: parsing string→`XmlNode` lives in `adapters/score/xml-tree.ts` (DOMParser), and `server/` may import only `core`. So the server can't enforce the constraint "every song must render and practise" for imports, editor saves or posts. | High |
| AD-22 | Body limit 5 MB "matching the import limit" is inconsistent: the 5 MB file limit applies to the uploaded file (`.mxl` is compressed; unzipped MusicXML can be several times larger), and JSON string escaping inflates it further. `/api/v1/import` batches have no size rule. | High |
| AD-10 | Prevents SW caching but not the browser HTTP cache: GET `/api/v1/*` responses without `Cache-Control: no-store` persist signed-in data on disk, contradicting CAP-16 "nothing is kept on the device". | High |
| AD-1 | Purity list now names Node/Fastify/Drizzle/Better Auth, but `eslint.config.js` `coreForbiddenPackages` doesn't (`fastify`, `drizzle-orm`, `better-auth`, `pg`, `node:*`). Note it in the rule so the story updates the lint list. No `server` element exists yet. | Medium |
| AD-17 | "Routes that need an account go through one guard" — enforceable only by convention; acceptable, but name the guard API (e.g. `requireAccount(route)`) so stories converge. | Low |
| AD-21 | Comment "length-capped" with no value; the single `core/schemas` owner makes it safe, but rate limiting for comments/reactions is absent (only auth routes are rate-limited) in a UGC product for beginners. | Medium |
| AD-23 | `savedFromPostId` behaviour on unpublish not stated (`ON DELETE SET NULL` vs dangling text). | Medium |
| Repo & CI | "Branch protection requires all of them" is a GitHub setting, not repo-enforceable; record it as a manual step. | Low |

### R3. Can anything under Deferred let two units diverge?

- **Reaction kinds:** safe (single union in `core`, first story fixes it).
- **Moderation / privacy:** safe as open spec questions; the note that moderation adds a `hidden` flag "without changing AD-21" is optimistic (public list queries would need a filter) but not a divergence risk now.
- **Production hosting/TLS/backups/CD:** acceptable per spec non-goal.
- **Rate-limit storage:** safe for one instance; but AD-23 "apply migrations at start" also assumes one instance — say both together.
- **Mailpit "latest stable at story time":** unpinned; two stories can get different behaviour. Pin it. (Low)
- **Router/i18n libraries:** settled (`wouter` in package.json). Fine.

No deferred item is itself a divergence risk; the risks are in what's *missing* (R1).

### R4. Ratifies vs contradicts the existing codebase

| Area | Code today | Spine | Assessment | Sev |
|---|---|---|---|---|
| Repo ports | Repo types live in `adapters/storage/*-repo.ts` (`ScoreRepo`, `ProfileRepo`, `SettingsRepo`…). No `core/ports`. | "Each persisted table has a repository interface in `core/ports`." | Contradicts; requires a refactor. Fine as a decision, but the spine presents it as existing. Call it out as a required migration story. | High |
| Store → repo | `settings-store.ts`, `profile-store.ts`, `library-store.ts`, `theory-store.ts`, `app/practice/save-run.ts`, `app/practice/history.ts`, `app/library/starters.ts`, `app/storage/boot.ts` all call `create*Repo(db)` from `adapters/storage` directly, using `useStorageStore.db`. | "Stores call `app/data`, never an adapter." | Contradicts; same refactor. Without the lint rule (R2) new code will copy the existing pattern. | High |
| Settings persistence | One Dexie `Settings` row, `id: 'settings'`, with nested `device`; `withDefaults` deep merge; validator rejects undeclared fields. | "Only `Settings.device.*` stays in Dexie"; server stores the synced part. | Spine doesn't say how the single row splits: new Dexie table/version? Is the Dexie row kept with defaults for signed-in? Which store merges server-synced + local device? | High |
| Guest run saving | `save-run.ts` saves guest runs (MVP behaviour); guests have history today. | AD-14: guests' runs are dropped. | Spec-driven change, fine, but existing guest history in IndexedDB becomes invisible for guests who never sign in; say whether it's kept (for later upload) or shown. | Medium |
| Starter rows | `starters.ts` upserts starter `Score` rows into Dexie for everyone. | Starters "come from content, never server rows". | Compatible for guests; for signed-in users, are starter rows still written to Dexie? (They're content, not user rows — state it.) | Medium |
| ExpectedNote cache | Dexie key `(scoreId, transpose, parserVersion)`. | Key adds `revision`. | Needs a Dexie version bump + migration; not mentioned. | Medium |
| CI | `.github/workflows/ci.yml`: `check`, `e2e` with `.nvmrc` (24). | Adds `server`, `integration`, `images`. | Ratifies and extends. Good. | — |
| Lint | `eslint.config.js` boundaries + core bans + audio owner + jsx-no-literals. | Same, plus `server` element. | Ratifies. | — |
| Structural seed | Existing `app/` dirs: `library`, `storage`, `network`, `theme`, `toast`, `mic`, `content`, `theory`. | Seed lists none of these. | Seed under-describes reality; `app/storage/boot.ts` is the natural home of the selector bootstrap. | Low |

### R5. Altitude dimensions decided / deferred / open

| Dimension | Status |
|---|---|
| Layering, purity, state, routing, naming, units, styling, i18n, errors, testing | Decided |
| Data ownership, schemas, migrations (both sides) | Decided, with gaps above |
| AuthN, sessions, CSRF | Decided (AD-17, AD-22) |
| AuthZ (owner scoping) | Decided (AD-16) |
| Public data exposure (author identity) | **Missing** (R1.5) |
| HTTP caching / security headers (CSP for UGC) | **Missing** — Caddy headers (CSP, `no-store` on `/api`, `nosniff`) not specified | 
| Environments | Decided (local), production deferred with SW/index rules |
| Deployment / CD / backups / TLS | Deferred, consistent with spec |
| Operations: logging | Decided |
| Operations: health checks, compose `depends_on`/healthcheck, graceful shutdown | **Missing** (Medium) |
| Dev seed data (CAP-21) | Mentioned, mechanism not decided (script? migration? excluded from prod image?) (Medium) |
| Secrets | Decided (env only, `.env.example`) |
| E2E for Google sign-in in CI | **Missing** — CI can't do real Google OAuth; success signal 2 needs a stub/test provider decision (Medium) |
| Offline/auth-unknown state | **Missing** (Critical, R1.1/R1.2) |

---

## Part 2 — Reconcile (SPEC + data-model → spine)

### SPEC capabilities

| Claim | Landed? | Notes |
|---|---|---|
| CAP-1 setup ≤3 steps, calibration | Yes (AD-2/4/14) | Gap: signed-in user on a new device — first-run must key off *account* profiles, and must not run when profiles failed to load offline (R1.1). |
| CAP-2 Tuner | Yes | Signed-in offline Tuner has no profile/A4 (R1.2). |
| CAP-3 import into account; ≤5 MB; on other devices | Partly | Size limit inconsistent with body limit (AD-22). Server can't validate MusicXML (AD-16). |
| CAP-4 MIDI experimental marker | Yes (source `midi`) | |
| CAP-5 range/transposition | Yes | |
| CAP-6 names, re-render without reload | Yes | |
| CAP-7 BPM, tempo changes | Partly | Tempo map with mid-song tempo changes not bound to transport (R1.8). |
| CAP-8/9 Wait/Tempo modes | Yes | |
| CAP-10 history signed-in only; guest never stored; Results offers sign-up | Mostly | Guest "sign up to save it" behaviour unstated (R1.9). PB for starters: `scoreRevision` meaning for `starter:` (contentVersion?) not stated (Medium). |
| CAP-11 hints | Yes | |
| CAP-12 lessons, progress saved | Yes | Lesson progress natural key collides under AD-16 (Critical). |
| CAP-13 settings sync except device.* | Partly | Settings split mechanism missing (R4). |
| CAP-14 offline: starters, lessons, Tuner, guest data; signed-in sees offline notice | Partly | Signed-in offline boot undefined (Critical). |
| CAP-15 email+pw (verify, reset), Google, sign-out; guest prompt not error | Yes (AD-17) | Google e2e in CI not decided. |
| CAP-16 server only, nothing on device; auto upload; nothing lost or duplicated | Partly | HTTP cache (H); natural-key merge rules for LessonProgress/SongPref/Settings on upload; duplicates of equivalent profiles from two devices; interrupted upload not tagged with the target userId (a different account signing in next would receive it) (Medium); multi-tab (High). |
| CAP-17 publish, browse as guest, save copy survives unpublish | Mostly | Signed-in practice of unsaved post (High); `savedFromPostId` on delete (Medium); Post has no source-score link in data-model. |
| CAP-18 reactions/comments, remove own | Yes | Removing own reaction implied, fine. Rate limiting absent (Medium). |
| CAP-19 full notation, undo/redo, playback, past runs | Mostly | AD-13 fixture list lacks slurs, dynamics, dots, key/time/tempo changes, accidentals — "every listed element survives save/reopen" isn't covered by the named fixtures (Medium). Save idempotency (High). "Melody-only copy" for unsupported input: new Score or new revision? (Medium). |
| CAP-20 from scratch, save, Wait mode, publish | Yes | |
| CAP-21 one command, seeded data, sign-up works locally | Mostly | Seed mechanism undecided (Medium). |
| CAP-22 CI blocks merge | Yes | Branch protection is a manual GitHub setting (Low). |

### Constraints

| Constraint | Landed? |
|---|---|
| Audio on device only; HTTPS | Yes (AD-10, AD-24) |
| Own origin only; Google the only third party; no CDN/analytics | Yes, but Google avatar URLs must never be rendered (High, R1.5) |
| Signed-in data only on server, no device copy | **Partly** — browser HTTP cache (`no-store`) and offline boot path (Critical) |
| Latency/60 fps/±5c | Yes (unchanged) |
| Browsers incl. Safari 16+ | Yes |
| sáo trúc only | Yes |
| Every song is MusicXML and must render+practise | **Partly** — enforced client-side only; server can't parse (High) |
| UGC for beginners | Partly — text-only comments; no rate limits, no CSP; moderation correctly left open |
| No CD | Yes |
| WCAG / glyph+word | Yes |
| 5 MB import, clear errors | Partly (size semantics) |
| Fingering chart swappable | Yes |
| Follows DESIGN/EXPERIENCE | n/a (UX drift for new screens is a bmad-ux item) |

### Non-goals

No contradictions. Real-time co-editing excluded and AD-20 "later save wins" is consistent. JSON export still a non-goal; spine doesn't add one.

### Assumptions

| Assumption | Spine |
|---|---|
| Starters always offline, open to guests | Consistent (AD-8, AD-10) |
| One melody staff | Consistent (AD-19) |
| Edit → new revision; runs keep revision | Consistent (AD-20) |
| Post is a snapshot; copies independent | Consistent (AD-21) |
| Self-hosted Postgres + own API | Consistent (AD-23/24) |
| Offline signed-in run not saved | Consistent (AD-14) |
| Two tabs: later save wins | Consistent (AD-20) |
| BPM presets, ratio stored | Consistent (AD-6 `tempoPct`) |
| — | Spine adds `[ASSUMPTION]` "account settings win on upload". SPEC CAP-16 says "all existing local data … settings" uploads. Not a contradiction for first-ever sign-in, but a narrowing; log it back to the spec memlog. (Medium) |

### data-model.md drift the spine now requires

1. **Score / ScoreRevision:** data-model keeps `musicXml` + `revision` on `Score` ("only an editor save replaces it"). AD-5/AD-20 make revisions immutable rows in `ScoreRevision`, `Score` pointing at latest. Add `ScoreRevision (scoreId, revision, musicXml, createdAt [, saveId])`; rewrite the Score note.
2. **ownerId on every user-owned table:** data-model has `ownerId` on Score only. AD-16 requires it on InstrumentProfile, PracticeSession, NoteResult (or via session), LessonProgress, Settings, SongPref (server side).
3. **Composite keys for natural-key tables (server):** Settings `(ownerId)`, LessonProgress `(ownerId, lessonId)`, SongPref `(ownerId, scoreId)`.
4. **User table vs Better Auth:** data-model `User { passwordHash?, googleId? }` doesn't match Better Auth's `user` / `account` / `session` / `verification` tables (password and provider IDs live in `account`). Re-derive, or state data-model's User is logical and AD-23 owns the physical auth tables.
5. **ExpectedNote cache key:** data-model `(scoreId, transpose, parserVersion)`; spine `(scoreId, revision, transpose, PARSER_VERSION)`. Also needs a Dexie version entry in the Versions table.
6. **Post:** add `sourceScoreId` (unique — "one post per source score") and the snapshotted `revision`; Reaction `kind` union reference; Comment `body` max length.
7. **Score:** `savedFromPostId` delete behaviour (`SET NULL`); clarify `source` for saved copies.
8. **Settings:** split into synced settings (server) and device settings (Dexie); phrase "excluded from future sync" is stale (there is no sync).
9. **Versions table:** needs version 3 (ExpectedNote key; any Settings split) and a note that server versions are Drizzle migrations (AD-23).
10. **PracticeSession for starters:** define what `scoreRevision` holds for `starter:<slug>` (contentVersion?).

---

## Suggested fixes (critical/high)

- **C1 (AD-16/AD-18 natural keys):** Server PK is `(ownerId, naturalKey)` for Settings, LessonProgress, SongPref; the "ID under another owner → `data.conflict`" rule applies only to UUID-keyed rows. AD-18 adds merge rules: LessonProgress keeps done/furthest step, SongPref and Settings: account wins.
- **C2 (offline/unknown auth):** Add an `auth: 'unknown'` state. Store a non-personal device hint such as `Settings.device.lastSignedIn: boolean`. When that hint is set and the session can't be read, `app/data` selects a remote adapter that returns `network.offline` and never falls back to Dexie, and first-run is suppressed. Get a spec ruling on which profile and settings an offline signed-in user's Tuner and starters use (defaults, or a device-cached active profile).
- **H AD-8 brownfield + lint:** State that moving repo types to `core/ports` and creating `app/data` is a required refactor story. Add a lint rule that only `app/data/**` may import `adapters/storage|remote`.
- **H Settings split:** Define `SyncedSettings = Omit<Settings,'device'>` (server) plus a Dexie `DeviceSettings` row (version 3). The settings store merges the two through `app/data`.
- **H server MusicXML validation:** Move a pure string→`XmlNode` parser into `core/musicxml`, or allow a `server/src/xml` adapter that produces `XmlNode`. The server runs parse and ExpectedNote derivation on every MusicXML write.
- **H revision idempotency:** Each save and publish carries a client `saveId` UUID. The server upserts by `(scoreId, saveId)` and assigns the revision number.
- **H size limits:** The limit applies to normalised MusicXML bytes (after unzip). The API body limit gets headroom for JSON escaping, and `/import` sends at most one score per batch.
- **H HTTP cache:** Every `/api/*` response carries `Cache-Control: no-store` (AD-10/AD-22). Set CSP and `nosniff` in the Caddyfile.
- **H multi-tab:** `app/auth` broadcasts session changes over `BroadcastChannel` and every tab's `app/data` swaps. `migrate-local` runs under a Web Lock.
- **H signed-in post practice:** Decide whether the run is not saved (with a prompt to save a copy) or saved with a text `scoreId = post:<id>` like starters. Write the choice into AD-21/AD-14.
- **H public identity:** Public payloads expose only `{ userId, displayName }`. Never email or `image`. Define where `displayName` comes from at email sign-up.

Counts: Critical 2, High 10, Medium 21, Low 6.
