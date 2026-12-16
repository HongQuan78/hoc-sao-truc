import { describe, expect, it } from 'vitest';
import { readPersistState, readStorageUsage, requestPersist } from './estimate';

const reject = () => Promise.reject(new Error('nope'));

describe('storage estimate helpers (story 33)', () => {
  it('reads usage and quota', async () => {
    expect(await readStorageUsage({ estimate: async () => ({ usage: 2_400_000, quota: 40_000_000 }) })).toEqual({
      kind: 'known',
      usage: 2_400_000,
      quota: 40_000_000,
    });
  });

  it('usage is unknown when the API is missing, rejects or says nothing', async () => {
    expect(await readStorageUsage(undefined)).toEqual({ kind: 'unknown' });
    expect(await readStorageUsage({})).toEqual({ kind: 'unknown' });
    expect(await readStorageUsage({ estimate: reject })).toEqual({ kind: 'unknown' });
    expect(await readStorageUsage({ estimate: async () => ({}) })).toEqual({ kind: 'unknown' });
  });

  it('a missing quota reads as 0', async () => {
    expect(await readStorageUsage({ estimate: async () => ({ usage: 10 }) })).toEqual({ kind: 'known', usage: 10, quota: 0 });
  });

  it('persist state: on, off, unsupported', async () => {
    const persist = async () => true;
    expect(await readPersistState({ persisted: async () => true, persist })).toBe('on');
    expect(await readPersistState({ persisted: async () => false, persist })).toBe('off');
    expect(await readPersistState(undefined)).toBe('unsupported');
    expect(await readPersistState({ persisted: async () => true })).toBe('unsupported');
    expect(await readPersistState({ persisted: reject, persist })).toBe('unsupported');
  });

  it('requesting persistence: on, denied, unsupported', async () => {
    expect(await requestPersist({ persist: async () => true })).toBe('on');
    expect(await requestPersist({ persist: async () => false })).toBe('denied');
    expect(await requestPersist({ persist: reject })).toBe('denied');
    expect(await requestPersist(undefined)).toBe('unsupported');
  });
});
