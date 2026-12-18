/**
 * The one Drizzle schema (AD-23). Story 38 ships the migration machinery only:
 * the baseline migration creates no tables. Story 40 adds the auth tables and
 * story 42 the account library; user-owned tables reference the user with
 * `ON DELETE CASCADE`.
 */
export {};
