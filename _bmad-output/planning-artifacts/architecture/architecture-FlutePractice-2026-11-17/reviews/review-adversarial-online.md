# Adversarial review: online-phase ADs (AD-8, AD-14..AD-24)

- **Target:** `ARCHITECTURE-SPINE.md` (updated 2026-12-17), with `data-model.md` and `SPEC.md` as companions
- **Lens:** build two units one level down (stories or epics, each by a different agent). Each obeys every AD to the letter, yet the two still build incompatibly. Every such pair is a hole, and each hole gets a proposed rule of 1–3 lines.
- **Date:** 2026-12-17

## Verdict

**Not ready to build the online phase.** The offline-era ADs hold up. The online ADs state good goals (one selector, server-owned data, immutable revisions, snapshot posts), but three things are left unpinned: **when** a data mode starts and ends (sign-in, sign-out, upload, other tabs), **which identity** a row is keyed by (natural keys, starters, revisions, posts), and **which shape** wins when builds differ. Four critical and eight high holes follow. Each one closes with a short rule; none needs a paradigm change.

---

## Critical

### C1. A sign-out or user switch sends in-flight writes to the wrong owner

- **Unit A (practice/song story):** a Tempo run starts while user X is signed in. At the run's end, AD-14 saves it "through `app/data`". The SongPref tempo flush fires "when the song is left" (data-model), and the editor saves on its own.
- **Unit B (auth story):** X signs out. AD-8 says "`app/data` swaps the adapter and every store reloads".
- **Clash:** the run ends, or the tempo flush fires, after the swap. Each AD is obeyed, and the write lands in the **guest Dexie adapter**: X's history now sits in IndexedDB on a shared device. When user Z later signs in on that device, AD-18 uploads X's run into **Z's account**.
- **Cross-tab variant:** tab B still shows X in memory. In tab A, X signs out and Z signs in, so the cookie is now Z's. Tab B's next write (a new PracticeSession UUID, or a SongPref) goes out with Z's cookie, and AD-16 scopes it to Z. It passes, because only rows are scoped, not the IDs they reference.
- **Proposed rule (AD-8 + AD-17):**
  > `app/data` stamps every operation with a data epoch `{mode, userId}` taken when the operation starts: at run start, editor open or debounce start. A write whose epoch differs from the current one is dropped with `auth.sessionChanged`, never re-routed. Sign-out first aborts active runs and editor sessions, cancels pending flushes, and clears every in-memory store and cache, then swaps.
  > `adapters/remote` sends `X-Expected-User: <userId>` on every request. The server rejects a mismatch with `auth.sessionChanged`. `app/auth` broadcasts auth changes to other tabs (BroadcastChannel), and they reload.

### C2. Several tabs during the first-sign-in upload

- **Unit A (`migrate-local`, AD-18):** reads the guest tables, uploads them in batches, and clears local user tables "only after every batch is confirmed".
- **Unit B (any guest feature in a second tab):** keeps the guest adapter, because its own session store hasn't refreshed. It writes LessonProgress, a SongPref tempo flush or an imported song to Dexie.
- **Clash:** rows written after A's read are deleted by A's clear (data loss), or written after the clear (signed-in device holding user rows, breaking AD-8 and CAP-16). If both tabs run `migrate-local`, the second clears while the first is still uploading.
- **Selector variant:** AD-18 says the upload runs "before `app/data` switches", and AD-8 says `app/data` picks the adapter "from the auth session". On a restart after an interrupted upload, the session already says signed in, so a selector built to AD-8 goes straight to remote. The learner then sees an account that is missing half its data, while the local rows sit unread.
- **Proposed rule (AD-18 + AD-8):**
  > `app/data` is a state machine: `guest → migrating → remote`. It enters `migrating` whenever a session exists and Dexie holds user rows, at sign-in or at start. Only `remote` reads the account.
  > The upload runs under a `navigator.locks` exclusive lock named `fp-data-mode`. Every guest-adapter write transaction first checks a Dexie `meta.mode` row and fails with `auth.sessionChanged` unless that row is `guest`. Other tabs are told to reload.

### C3. An interrupted upload is retried into a different account

- **Unit A (`migrate-local`):** "an interrupted upload keeps local data and retries on the next start while signed in."
- **Unit B (auth on a shared device):** X signs in and the upload stops halfway. X signs out, then Z signs in.
- **Clash:** the retry sends the rest of the guest data to **Z**. Half of one person's history ends up in each account. Nothing in AD-18 binds a pending upload to the account it started for.
- **Proposed rule (AD-18):**
  > On its first batch, `migrate-local` records `meta.migrationTargetUserId` in Dexie. It resumes only for that user. Under any other session, it asks the user whether to upload the data to this account or discard it, and never uploads silently.

### C4. Score row and ScoreRevision are two owners of the MusicXML; full-row upserts undo saves

- **data-model.md:** `Score` holds `musicXml` and `revision`, and "an editor save replaces it". **AD-20:** an immutable `ScoreRevision` table, with `Score` pointing at the latest revision. Two stories could build two different storage designs, and both can cite a source.
- **Unit A (library and song metadata: transpose, rename):** AD-16 says writes are "upserts by client-generated ID", so this unit PUTs the whole `Score` row it loaded, including `revision: 4`.
- **Unit B (editor):** in another tab, it saves revision 5.
- **Clash:** A's upsert resets `Score.revision` to 4, and possibly its `musicXml` too. Revision 5 still exists but becomes unreachable. AD-20's "neither is lost" holds in the table and fails for the user.
- **Proposed rule (AD-20 + AD-16 + data-model):**
  > On the server, MusicXML lives only in `ScoreRevision`. `Score.latestRevision` is set only by the server, inside the revision-insert transaction.
  > Score metadata changes through `PATCH` of named fields. Fields left out of a PATCH are unchanged. A client never writes `revision`, `latestRevision` or `musicXml` on `Score`.
  > The data-model is to be updated to match.

## High

### H1. Natural-key tables conflict with "upsert by client ID; other owner → `data.conflict`"

- SongPref is keyed by `scoreId` (`starter:ru-con` for every user), LessonProgress by `lessonId`, and Settings is a single row.
- A server story built to AD-16 makes the client key the primary key. The second user to set a tempo for the same starter then gets `data.conflict`.
- AD-18's import also replays guest SongPref and LessonProgress over the account's own rows, with no merge rule.
- **Rule:**
  > Tables with natural keys (SongPref, LessonProgress, Settings) use the server key `(ownerId, naturalKey)`. The other-owner conflict applies only to UUID tables.
  > On import, natural-key rows merge as follows: the account row wins, and LessonProgress takes `max(done, step)`.

### H2. The settings port mixes device and synced fields

- AD-8 lists one "settings" port, and the selector picks its adapter. AD-16 says the remote side never sends `device.*`.
- The settings-store story saves the whole Settings object through that port. The remote adapter strips `device.*`, so a signed-in user's latency calibration is silently lost.
- AD-18 then clears "local user tables". The v1 Dexie Settings row holds both the device and the synced fields, so clearing it wipes the device offsets, and keeping it leaves the guest's synced settings behind.
- **Rule:**
  > Two ports and two schemas: `SyncedSettingsRepo`, which the selector picks, and `DeviceSettingsRepo`, which is always Dexie and is never swapped.
  > A Dexie upgrade moves `device.*` into its own row.

### H3. Starter songs have no revision, no home for per-user fields, and no history copy

- **Revision:**
  - AD-14 snapshots `scoreRevision`, and AD-20 says history renders the revision played. Starters have only `contentVersion`, and AD-8 says they are "never server rows".
  - After a content update, the old MusicXML is not in the bundle, so a history unit can't render it. A practice unit writes `scoreRevision: 1` for every starter, and personal bests then compare runs across different content.
- **Transpose:**
  - `Score.transpose` is a Score field. A signed-in user's transpose for a starter therefore has nowhere to live: a PUT to `/scores/starter:x` either fails or creates the server row that AD-8 forbids.
  - For retired starters, data-model's "a stored `starter:<slug>`" exists only for guests.
- **Cache key:**
  - The ExpectedNote cache key in data-model is `(scoreId, transpose, parserVersion)`, while AD-5 says `(scoreId, revision, transpose, PARSER_VERSION)`. Neither includes `contentVersion`.
  - A guest's cache therefore stays stale after a starter update.
- **Rule:**
  > For starters, `scoreRevision := contentVersion`. Content keeps every shipped version of a starter's MusicXML that any history can reference, or else history renders NoteResults without the sheet behind an i18n notice.
  > Per-user state for any song (transpose, tempo, hidden) lives in SongPref, never in a Score row.
  > The ExpectedNote key is `(scoreId, revision|contentVersion, transpose, PARSER_VERSION)`, and data-model is to be fixed to match.

### H4. Post identity and provenance are unspecified

- data-model's `Post` has no `sourceScoreId` or `sourceRevision`, but AD-21 says "one post per source score" and "republish replaces".
- One unit republishes in place, keeping the same `postId`. Another creates a new post. With the second, reactions and comments are lost and `savedFromPostId` dangles.
- A signed-in user who practises a post without saving it gets a run under `scoreId: post:<id>`. AD-21 forbids persisting this only for guests. History then can't render it after a republish or unpublish.
- **Rule:**
  > `Post(id, sourceScoreId UNIQUE, sourceRevision, musicXml…)`. `postId` is stable across republish, and reactions and comments are kept.
  > Runs on a `post:*` score are never saved, for anyone. Results say "save to my songs to keep history".

### H5. NoteKey text form, and editor hit-testing through `keyAt`

- **Text form:**
  - `beatInMeasure` is a float. The parser computes 1/3 as `0.3333333333`, and OSMD's `Fraction.RealValue` yields `0.33333334`.
  - Both units follow AD-13, yet with tuplets, which the editor now adds, the keys don't join.
- **Editor selection:**
  - AD-19 maps clicks through `keyAt`. AD-13 builds `keyAt` from ExpectedNotes, which skip rests and grace notes and merge ties.
  - The renderer unit returns no key for a rest or the second half of a tie, so the editor unit can't select them. It also can't tell apart the passes of a repeat, since `passIndex` is ambiguous for a single graphical note.
- **Rule:**
  > `beatInMeasure` in NoteKey is an exact reduced fraction string (`"1/3"`). Floats are never used in keys.
  > The editor maps clicks by **model ID**: `toMusicXml` writes each event's ID as `<note id>`, and the renderer exposes `modelIdAt(graphical)` and `elementForModelId(id)`. `keyAt` stays practice-only.

### H6. An old PWA build against a newer API: strict validators and an undefined "previous build"

- AD-8 says "both adapters … validate with `core/schemas`", and data-model says older validators reject undeclared fields. AD-15 says "the web adapter ignores unknown response fields". A schema unit that builds strict validators breaks the old client on the first added field.
- With `registerType: 'prompt'` and the banner suppressed, a build can stay installed for months, so "the previous web build" covers no real build.
- An old client that does read-modify-write drops fields it doesn't know about (see C4).
- **Rule:**
  > The remote adapter parses responses in *strip* mode, and only local Dexie reads stay strict.
  > The client sends `X-App-Build`, and the server holds `MIN_CLIENT_BUILD`. Below it, every call returns `app.updateRequired`, which forces the update prompt even mid-session once the run ends.
  > An unknown `ErrorCode` maps to `error.unknown`.

### H7. Saving a revision is neither idempotent nor numbered by one owner

- AD-16's idempotency means "upsert by client-generated ID", but `ScoreRevision (scoreId, revision)` has no client ID.
- An editor unit that numbers revisions as `n+1` on the client collides with the other tab's save. If it doesn't, a retried save after a timeout creates a duplicate revision.
- **Rule:**
  > `POST /scores/:id/revisions {revisionId: uuid, baseRevision, musicXml}`. The server assigns the next number in a transaction and replays by `revisionId`.
  > The response returns the number assigned, and the editor shows "a newer version was saved elsewhere" when `baseRevision` is no longer the latest.

### H8. References are not checked for ownership

- AD-16 scopes rows to their owner, but a PracticeSession's `profileId` and `scoreId` and a NoteResult's `sessionId` are not checked against that owner. Through C1's stale-tab path, or a crafted request, one user's rows can point at another user's IDs.
- **Rule:**
  > Server services check that every UUID reference in a write belongs to the session user. The `starter:*` prefix is the only reference exempt from that check, and a write is rejected with `data.conflict` otherwise.

## Medium (9)

- **M1.** A PracticeSession and its NoteResults can be saved separately. A partial failure leaves a session with no notes that still counts toward personal bests. **Rule:** one request and one transaction per run.
- **M2.** When a session expires, there is no single owner for the 401. **Rule:** `adapters/remote` maps 401 to `auth.required`, and only `app/auth` acts on it, switching to signed out through the C1 path.
- **M3.** Guest Dexie ExpectedNote rows (derived from the guest's own imports) are not named in AD-18's clear. The signed-in memory cache is not named in the sign-out reset. **Rule:** clear both.
- **M4.** Deleting a song doesn't say what happens to its sessions (FK cascade or kept), to its revisions, or to its Post. **Rule:** state a cascade per relation in AD-23.
- **M5.** If a profile is deleted on device A, the synced `activeProfileId` on device B dangles. **Rule:** fall back on read to the first profile, and run setup if none remain.
- **M6.** "Save to my songs" has no idempotency key, so a double tap creates two copies. **Rule:** the client sends the new `scoreId`.
- **M7.** For a signed-in user, retired starters have no stored row to list from. **Rule:** derive the list from SongPref and sessions whose `starter:*` slug no longer ships.
- **M8.** AD-18's "account has no settings yet" check races when two devices sign in for the first time together. **Rule:** insert the settings only if absent, in one statement.
- **M9.** Better Auth's user ID format versus `ownerId` and the UUID assumption. **Rule:** `ownerId` is text and takes Better Auth's ID as-is.

## Low (3)

- **L1.** A signed-in user's lesson progress made offline is silently lost. Show the same offline notice as Results.
- **L2.** The noise gate is synced, but it depends on the device. Consider moving it to `device.*`.
- **L3.** Legacy guest sessions that have no `scoreRevision` upload as `1`, which should be stated in AD-18.
