import { existsSync } from 'node:fs';
import { BUNDLE_PATH, requireTestDatabaseUrl } from './harness';

/**
 * Fails the whole integration run (never skips) when there is no test
 * database or no bundle, so CI cannot pass vacuously.
 */
export default function setup(): void {
  requireTestDatabaseUrl();
  if (!existsSync(BUNDLE_PATH)) {
    throw new Error(`${BUNDLE_PATH} is missing: build it first (\`npm -w server run build\`, or run \`npm run server:integration\`).`);
  }
}
