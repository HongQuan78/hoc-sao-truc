import { describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from './config';

const base = { PUBLIC_ORIGIN: 'https://localhost:8443', DATABASE_URL: 'postgres://u:p@db:5432/app' };

function errorOf(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (err) {
    if (err instanceof ConfigError) return err;
    throw err;
  }
  throw new Error('expected a ConfigError');
}

describe('loadConfig', () => {
  it('reads the required variables and applies defaults', () => {
    expect(loadConfig(base)).toEqual({
      publicOrigin: 'https://localhost:8443',
      databaseUrl: 'postgres://u:p@db:5432/app',
      host: '0.0.0.0',
      port: 3000,
      logLevel: 'info',
      seedDevData: false,
    });
  });

  it('reads the optional variables', () => {
    const config = loadConfig({ ...base, HOST: '127.0.0.1', PORT: '4000', LOG_LEVEL: 'debug', SEED_DEV_DATA: 'true' });
    expect(config).toMatchObject({ host: '127.0.0.1', port: 4000, logLevel: 'debug', seedDevData: true });
  });

  it.each(['DATABASE_URL', 'PUBLIC_ORIGIN'])('names a missing %s', (name) => {
    const err = errorOf({ ...base, [name]: undefined });
    expect(err.variable).toBe(name);
    expect(err.message).toContain(name);
  });

  it('treats a blank value as missing', () => {
    expect(errorOf({ ...base, DATABASE_URL: '  ' }).variable).toBe('DATABASE_URL');
  });

  it.each([
    ['PUBLIC_ORIGIN', 'localhost:8443'],
    ['PUBLIC_ORIGIN', 'https://localhost:8443/app'],
    ['DATABASE_URL', 'mysql://db/app'],
    ['PORT', 'abc'],
    ['PORT', '70000'],
    ['LOG_LEVEL', 'loud'],
    ['SEED_DEV_DATA', 'yes'],
  ])('rejects an invalid %s (%s)', (name, value) => {
    expect(errorOf({ ...base, [name]: value }).variable).toBe(name);
  });

  it.each([
    ['https://localhost:443', 'https://localhost'],
    ['https://LocalHost:8443', 'https://localhost:8443'],
    ['http://example.test:80/', 'http://example.test'],
  ])('accepts and normalises PUBLIC_ORIGIN %s', (value, origin) => {
    expect(loadConfig({ ...base, PUBLIC_ORIGIN: value }).publicOrigin).toBe(origin);
  });

  it.each(['ftp://localhost', 'https://u:p@localhost', 'https://localhost/?x=1', 'https://localhost/#a', 'https://localhost?'])(
    'rejects PUBLIC_ORIGIN %s',
    (value) => {
      expect(errorOf({ ...base, PUBLIC_ORIGIN: value }).variable).toBe('PUBLIC_ORIGIN');
    },
  );

  it.each([
    ['TRUE', true],
    ['True', true],
    ['FALSE', false],
  ])('reads SEED_DEV_DATA=%s case-insensitively', (value, expected) => {
    expect(loadConfig({ ...base, SEED_DEV_DATA: value }).seedDevData).toBe(expected);
  });

  it('normalises a trailing slash on PUBLIC_ORIGIN', () => {
    expect(loadConfig({ ...base, PUBLIC_ORIGIN: 'https://localhost:8443/' }).publicOrigin).toBe('https://localhost:8443');
  });
});
