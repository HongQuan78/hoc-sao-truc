/**
 * Server configuration, read only from the environment (AD-24). `.env.example`
 * documents every variable; compose supplies the dev defaults.
 */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type Config = {
  /** The one origin of app and API, e.g. `https://localhost:8443`. CSRF and auth (stories 40+) trust only this. */
  readonly publicOrigin: string;
  readonly databaseUrl: string;
  readonly host: string;
  readonly port: number;
  readonly logLevel: LogLevel;
  /** Run `db/seed.ts` after migrations. Development only. */
  readonly seedDevData: boolean;
  /** Signs session cookies and verification links. At least 32 characters. */
  readonly authSecret: string;
  /** Where the `Mailer` delivers, e.g. `smtp://mail:1025`. */
  readonly smtpUrl: string;
  /** The From header, e.g. `Gió Trúc <no-reply@example.com>`. */
  readonly mailFrom: string;
};

export class ConfigError extends Error {
  readonly variable: string;
  constructor(variable: string, problem: string) {
    super(`${variable} ${problem}`);
    this.name = 'ConfigError';
    this.variable = variable;
  }
}

type Env = Readonly<Record<string, string | undefined>>;

function required(env: Env, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new ConfigError(name, 'is required but not set');
  return value;
}

function optional(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function parseOrigin(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError('PUBLIC_ORIGIN', 'must be an origin such as https://localhost:8443');
  }
  const structural =
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    url.pathname === '/' &&
    url.search === '' &&
    url.hash === '' &&
    url.username === '' &&
    url.password === '' &&
    !value.includes('?') &&
    !value.includes('#');
  if (!structural) {
    throw new ConfigError('PUBLIC_ORIGIN', 'must be an origin (scheme, host and port only) such as https://localhost:8443');
  }
  return url.origin;
}

function parseDatabaseUrl(value: string): string {
  if (!/^postgres(ql)?:\/\//.test(value)) throw new ConfigError('DATABASE_URL', 'must be a postgres:// URL');
  return value;
}

function parsePort(value: string | undefined): number {
  if (value === undefined) return 3000;
  const port = Number(value);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('PORT', 'must be an integer from 0 to 65535');
  return port;
}

function parseLogLevel(value: string | undefined): LogLevel {
  if (value === undefined) return 'info';
  if (!(LOG_LEVELS as readonly string[]).includes(value)) throw new ConfigError('LOG_LEVEL', `must be one of ${LOG_LEVELS.join(', ')}`);
  return value as LogLevel;
}

function parseBoolean(name: string, value: string | undefined): boolean {
  const normalised = value?.toLowerCase();
  if (normalised === undefined || normalised === 'false' || normalised === '0') return false;
  if (normalised === 'true' || normalised === '1') return true;
  throw new ConfigError(name, 'must be true or false');
}

const AUTH_SECRET_MIN = 32;

function parseAuthSecret(value: string): string {
  if (value.length < AUTH_SECRET_MIN) throw new ConfigError('AUTH_SECRET', `must be at least ${AUTH_SECRET_MIN} characters`);
  return value;
}

/** The error never echoes the value: it may hold the SMTP password. */
function parseSmtpUrl(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || (url.protocol !== 'smtp:' && url.protocol !== 'smtps:') || !url.hostname) {
    throw new ConfigError('SMTP_URL', 'must be an smtp:// or smtps:// URL such as smtp://mail:1025');
  }
  return value;
}

function parseMailFrom(value: string): string {
  if (!/^(?:[^<>\r\n]*<[^<>@\s]+@[^<>@\s]+>|[^<>@\s]+@[^<>@\s]+)$/.test(value)) {
    throw new ConfigError('MAIL_FROM', 'must be an address such as no-reply@example.com or Name <no-reply@example.com>');
  }
  return value;
}

/** Throws `ConfigError` naming the first missing or invalid variable. */
export function loadConfig(env: Env): Config {
  return {
    publicOrigin: parseOrigin(required(env, 'PUBLIC_ORIGIN')),
    databaseUrl: parseDatabaseUrl(required(env, 'DATABASE_URL')),
    host: optional(env, 'HOST') ?? '0.0.0.0',
    port: parsePort(optional(env, 'PORT')),
    logLevel: parseLogLevel(optional(env, 'LOG_LEVEL')),
    seedDevData: parseBoolean('SEED_DEV_DATA', optional(env, 'SEED_DEV_DATA')),
    authSecret: parseAuthSecret(required(env, 'AUTH_SECRET')),
    smtpUrl: parseSmtpUrl(required(env, 'SMTP_URL')),
    mailFrom: parseMailFrom(required(env, 'MAIL_FROM')),
  };
}
