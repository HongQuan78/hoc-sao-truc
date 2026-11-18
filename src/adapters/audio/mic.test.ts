import { describe, expect, it, vi } from 'vitest';
import { MIC_CONSTRAINTS, micErrorFrom, openMic } from './mic';

const domError = (name: string) => Object.assign(new Error(name), { name });

function nav(getUserMedia?: (c: MediaStreamConstraints) => Promise<MediaStream>, audioSession?: { type: string }) {
  return { mediaDevices: getUserMedia ? { getUserMedia } : undefined, audioSession } as unknown as Navigator;
}

describe('openMic (AD-2, AD-12)', () => {
  it('opens with echoCancellation, noiseSuppression and autoGainControl off, and sets play-and-record', async () => {
    const stream = {} as MediaStream;
    const gum = vi.fn(async () => stream);
    const session = { type: 'auto' };
    const r = await openMic(nav(gum, session));
    expect(r).toEqual({ ok: true, value: stream });
    expect(gum).toHaveBeenCalledWith(MIC_CONSTRAINTS);
    expect(MIC_CONSTRAINTS.audio).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false });
    expect(session.type).toBe('play-and-record');
  });

  it('returns mic.unsupported when the API is missing', async () => {
    const r = await openMic(nav());
    expect(!r.ok && r.error.code).toBe('mic.unsupported');
    const none = await openMic(undefined);
    expect(!none.ok && none.error.code).toBe('mic.unsupported');
  });

  it.each([
    ['NotAllowedError', 'mic.denied'],
    ['SecurityError', 'mic.denied'],
    ['NotFoundError', 'mic.nodevice'],
    ['OverconstrainedError', 'mic.nodevice'],
    ['NotReadableError', 'mic.nodevice'],
    ['AbortError', 'mic.nodevice'],
    ['InvalidStateError', 'mic.nodevice'],
    ['SomethingNewError', 'mic.denied'],
    ['TypeError', 'mic.unsupported'],
  ])('maps a %s rejection to %s without throwing', async (name, code) => {
    const r = await openMic(nav(async () => Promise.reject(domError(name))));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error.code).toBe(code);
    expect(micErrorFrom(domError(name)).code).toBe(code);
  });

  it('falls back to mic.denied for an unnamed rejection, keeping the detail', () => {
    expect(micErrorFrom('weird')).toEqual({ code: 'mic.denied', detail: 'weird' });
  });
});
