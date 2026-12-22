import { hashPassword } from 'better-auth/crypto';
import type { Db } from './client';
import { account, user } from './schema';

/** The development sign-in (README). Seeded only when `SEED_DEV_DATA=true`; never enable that on a public server. */
export const DEV_ACCOUNT = { name: 'Lan', email: 'dev@giotruc.test', password: 'giotruc-dev' } as const;

/**
 * Development seed data, run after migrations when `SEED_DEV_DATA=true`
 * (compose sets it; the image default is off). It must stay idempotent:
 * every insert is an upsert or `ON CONFLICT DO NOTHING`, so a restart adds nothing.
 *
 * Seeds one verified account. Story 42 adds sample songs.
 */
export async function seedDevData(db: Db): Promise<void> {
  const { name, email, password } = DEV_ACCOUNT;
  await db.transaction(async (tx) => {
    const [created] = await tx.insert(user).values({ name, email, emailVerified: true }).onConflictDoNothing({ target: user.email }).returning({ id: user.id });
    // Already seeded: leave it alone, so a changed name or password survives a restart.
    if (!created) return;
    await tx.insert(account).values({ accountId: created.id, providerId: 'credential', userId: created.id, password: await hashPassword(password) });
  });
}
