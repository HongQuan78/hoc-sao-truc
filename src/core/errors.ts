/**
 * The single error registry (AD-12). Every code needs `error.<code>.title` and
 * `error.<code>.next` in both i18n catalogs; a unit test enforces this.
 */
export const ERROR_CODES = [
  'storage.blocked',
  'storage.version',
  'storage.write',
  'content.schema',
  'mic.denied',
  'mic.nodevice',
  'mic.unsupported',
  'audio.context',
  'import.tooLarge',
  'import.unsupported',
  'import.badFile',
  'import.noMelody',
  'sheet.render',
  'playback.samples',
  'playback.audio',
  'app.unknown',
  'auth.sessionChanged',
  'auth.invalidCredentials',
  'auth.unverified',
  'auth.linkExpired',
  'auth.rateLimited',
  'auth.foreignOrigin',
  'auth.required',
  'auth.invalidInput',
  'auth.wrongPassword',
  'network.offline',
  'api.failed',
  'db.unavailable',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type AppError = {
  readonly code: ErrorCode;
  /** Developer-facing detail. Never shown raw to the learner. */
  readonly detail?: string;
};

export function appError(code: ErrorCode, detail?: string): AppError {
  return detail === undefined ? { code } : { code, detail };
}

export function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && (ERROR_CODES as readonly string[]).includes(value);
}
