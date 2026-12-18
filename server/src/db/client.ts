import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

export type Db = NodePgDatabase;

export type DbConnection = {
  readonly db: Db;
  close(): Promise<void>;
};

/** Opens the Postgres pool. Only main.ts calls this; nothing connects at import time. */
export function connect(databaseUrl: string): DbConnection {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 5_000 });
  // An idle client losing its connection must not crash the process; the next query reports it.
  pool.on('error', () => {});
  return { db: drizzle(pool), close: () => pool.end() };
}

/** `SELECT 1`: resolves when the database answers, rejects otherwise. */
export async function ping(db: Db): Promise<void> {
  await db.execute(sql`select 1`);
}
