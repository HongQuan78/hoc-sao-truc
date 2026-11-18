import type { ErrorCode } from '../../core/errors';

const MAX_CODES = 20;
const recent: ErrorCode[] = [];

/** Keeps the last 20 error codes in memory only (AD-12). Never persisted or sent. */
export function recordErrorCode(code: ErrorCode): void {
  recent.push(code);
  if (recent.length > MAX_CODES) recent.splice(0, recent.length - MAX_CODES);
}

export function recentErrorCodes(): readonly ErrorCode[] {
  return [...recent];
}

export function clearErrorCodes(): void {
  recent.length = 0;
}

/** Audio facts get filled in by the audio engine in later stories. */
export type AudioDiagnostics = {
  sampleRate: number | null;
  baseLatency: number | null;
  outputLatency: number | null;
};

let audio: AudioDiagnostics = { sampleRate: null, baseLatency: null, outputLatency: null };

export function setAudioDiagnostics(next: AudioDiagnostics): void {
  audio = next;
}

export type Diagnostics = {
  appVersion: string;
  userAgent: string;
  audio: AudioDiagnostics;
  lastErrorCodes: readonly ErrorCode[];
};

export function buildDiagnostics(): Diagnostics {
  return {
    appVersion: __APP_VERSION__,
    userAgent: typeof navigator === 'undefined' ? 'unknown' : navigator.userAgent,
    audio,
    lastErrorCodes: recentErrorCodes(),
  };
}

/** Copies diagnostics to the clipboard. The text stays on the device unless the learner pastes it. */
export async function copyDiagnostics(): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(JSON.stringify(buildDiagnostics(), null, 2));
    return true;
  } catch {
    return false;
  }
}
