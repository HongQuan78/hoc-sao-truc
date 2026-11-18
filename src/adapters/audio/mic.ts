import { appError, type AppError } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';

/**
 * Raw mic: the browser's speech filters distort pitch, so they are all off
 * (pitch-and-scoring.md §1, AD-2).
 */
export const MIC_CONSTRAINTS: MediaStreamConstraints = {
  audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  video: false,
};

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

/** iOS/Safari: keep mic and playback on one session (AD-2). No-op where unsupported. */
export function setPlayAndRecordSession(nav: Navigator | undefined = globalThis.navigator): void {
  const session = (nav as AudioSessionNavigator | undefined)?.audioSession;
  if (!session) return;
  try {
    session.type = 'play-and-record';
  } catch {
    // Read-only or unsupported value: the default session still records.
  }
}

/** Maps a getUserMedia rejection to an error code (AD-12). */
export function micErrorFrom(e: unknown): AppError {
  const name = e instanceof Error || (typeof e === 'object' && e !== null && 'name' in e) ? String((e as { name: unknown }).name) : '';
  const detail = name || String(e);
  switch (name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return appError('mic.denied', detail);
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
    case 'NotReadableError':
    case 'AbortError': // device busy or hardware fault
    case 'InvalidStateError':
      return appError('mic.nodevice', detail);
    case 'TypeError':
    case 'NotSupportedError':
      return appError('mic.unsupported', detail);
    default:
      return appError('mic.denied', detail);
  }
}

/**
 * Opens the microphone with all processing off. Never throws: a missing API,
 * a denied permission or a missing device comes back as an error code.
 */
export async function openMic(nav: Navigator | undefined = globalThis.navigator): Promise<Result<MediaStream, AppError>> {
  const devices = nav?.mediaDevices;
  if (!devices || typeof devices.getUserMedia !== 'function') {
    return err(appError('mic.unsupported', 'navigator.mediaDevices.getUserMedia is missing'));
  }
  setPlayAndRecordSession(nav);
  try {
    return ok(await devices.getUserMedia(MIC_CONSTRAINTS));
  } catch (e) {
    return err(micErrorFrom(e));
  }
}
