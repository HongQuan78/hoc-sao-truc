// drizzle-kit config (AD-23). `npm -w server run db:generate` writes a new
// forward-only migration into drizzle/ from src/db/schema.ts; commit it.
import { defineConfig } from 'drizzle-kit';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
});
