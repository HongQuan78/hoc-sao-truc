import { migrate } from 'drizzle-orm/node-postgres/migrator';
import type { Db } from './client';

/**
 * Applies the pending drizzle-kit migrations in `migrationsFolder` (AD-23).
 * Already-applied migrations are skipped (drizzle records them in
 * `drizzle.__drizzle_migrations`); a failure rejects, and main.ts exits non-zero.
 */
export async function runMigrations(db: Db, migrationsFolder: string): Promise<void> {
  await migrate(db, { migrationsFolder });
}
