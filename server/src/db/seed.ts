import type { Db } from './client';

/**
 * Development seed data, run after migrations when `SEED_DEV_DATA=true`
 * (compose sets it; the image default is off). It must stay idempotent:
 * every insert is an upsert or `ON CONFLICT DO NOTHING`, so a restart adds nothing.
 *
 * Nothing is seeded yet. Story 40 adds a verified dev account and story 42 sample songs.
 */
export async function seedDevData(_db: Db): Promise<void> {}
