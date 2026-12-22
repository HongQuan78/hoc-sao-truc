/** Story 39 matrix "No test DB": the integration run fails naming TEST_DATABASE_URL, never skips. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { requireTestDatabaseUrl } from './harness';
import setup from './global-setup';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('integration harness without a test database', () => {
  it.each([undefined, '', '   '])('requireTestDatabaseUrl throws naming TEST_DATABASE_URL for %j', (value) => {
    vi.stubEnv('TEST_DATABASE_URL', value);
    expect(() => requireTestDatabaseUrl()).toThrow(/^TEST_DATABASE_URL is not set/);
  });

  it('global setup fails the run before any test', () => {
    vi.stubEnv('TEST_DATABASE_URL', undefined);
    expect(() => setup()).toThrow(/TEST_DATABASE_URL/);
  });

  it('returns the trimmed URL when set', () => {
    vi.stubEnv('TEST_DATABASE_URL', ' postgres://a@b/c ');
    expect(requireTestDatabaseUrl()).toBe('postgres://a@b/c');
  });
});
