# Deferred Work

- source_spec: `_bmad-output/specs/spec-flutepractice/stories/1-app-shell-tooling-ci-offline-pwa.md`
  summary: Decide and test what an older build does when IndexedDB holds a newer schema. Dexie 4 opens the newer database as-is, and the strict settings validation means a later write could overwrite a newer record.
  evidence: The db test "never throws when the stored DB is newer" accepts either outcome, so this is not yet verified either way. Settle it by fixing the contract (a storage.version prompt, or read-only mode) when the first version(2) lands.
