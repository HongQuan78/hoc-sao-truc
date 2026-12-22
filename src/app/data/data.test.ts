import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdapterSet } from '../../core/ports';
import { ok } from '../../core/result';
import { DEFAULT_DEVICE_SETTINGS, DEFAULT_SETTINGS, type InstrumentProfile } from '../../core/schemas';
import { useStorageStore } from '../stores/storage-store';
import { closeData, data, openData, suspendData, useDataModeStore } from './index';
import { createMemoryAdapterSet } from './memory';
import { chooseBootMode, createModeMachine, DATA_CHANNEL, type Channel, type ModeMessage } from './mode';

const device = { get: async () => ok(DEFAULT_DEVICE_SETTINGS), put: async (d: typeof DEFAULT_DEVICE_SETTINGS) => ok(d) };
const memory = () => createMemoryAdapterSet(device);

/** A pair of in-process channels standing in for two tabs' BroadcastChannels. */
function channelPair(): [Channel, Channel] {
  const listeners: [((e: { data: unknown }) => void)[], ((e: { data: unknown }) => void)[]] = [[], []];
  const make = (me: 0 | 1): Channel => ({
    postMessage: (message: ModeMessage) => listeners[me === 0 ? 1 : 0].forEach((l) => l({ data: message })),
    addEventListener: (_type, l) => listeners[me].push(l),
    close: () => listeners[me].splice(0),
  });
  return [make(0), make(1)];
}

afterEach(() => {
  closeData();
  useStorageStore.setState({ issue: null });
  vi.restoreAllMocks();
});

describe('chooseBootMode (AD-8)', () => {
  it.each([
    [false, true, 'guest'],
    [false, false, 'guest'],
    [true, true, 'guest'],
    [true, false, 'unknown'],
  ] as const)('lastSignedIn %s, online %s → %s', (lastSignedIn, online, mode) => {
    expect(chooseBootMode({ lastSignedIn, online })).toBe(mode);
  });
});

describe('mode machine: epochs', () => {
  it('start and every switch bump the epoch, stamped with mode and user', () => {
    const m = createModeMachine({ adapters: () => memory() });
    expect(m.epoch()).toEqual({ n: 0, mode: 'guest', userId: null });
    m.start('guest');
    expect(m.epoch()).toEqual({ n: 1, mode: 'guest', userId: null });
    m.switchTo('remote', 'u1');
    expect(m.epoch()).toEqual({ n: 2, mode: 'remote', userId: 'u1' });
  });

  it('a call whose epoch changed before it finished is dropped as auth.sessionChanged', async () => {
    const m = createModeMachine({ adapters: () => memory() });
    m.start('guest');
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const pending = m.run(async (repos) => {
      await gate;
      return repos.settings.get();
    });
    m.switchTo('unknown');
    release();
    expect(await pending).toMatchObject({ ok: false, error: { code: 'auth.sessionChanged' } });
    // A call stamped after the switch goes through.
    expect(await m.run((repos) => repos.settings.get())).toEqual({ ok: true, value: DEFAULT_SETTINGS });
  });

  it('without adapters a call is storage.write; a thrown op becomes storage.write too', async () => {
    const m = createModeMachine({ adapters: () => null });
    m.start('remote');
    expect(await m.run(async () => ok(1))).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    m.replace(memory());
    expect(await m.run(async () => Promise.reject(new Error('boom')))).toMatchObject({ ok: false, error: { code: 'storage.write' } });
  });

  it('a switch posts on the channel and the other tab reloads; booting does not', () => {
    const [a, b] = channelPair();
    const reloadA = vi.fn();
    const reloadB = vi.fn();
    const tabA = createModeMachine({ adapters: () => memory(), reload: reloadA });
    const tabB = createModeMachine({ adapters: () => memory(), reload: reloadB });
    tabA.connect(a);
    tabB.connect(b);
    tabA.start('guest');
    tabB.start('guest');
    expect(reloadA).not.toHaveBeenCalled();
    expect(reloadB).not.toHaveBeenCalled();
    tabA.switchTo('unknown');
    expect(reloadB).toHaveBeenCalledOnce();
    expect(reloadA).not.toHaveBeenCalled();
  });

  it('a foreign message on the channel is ignored', () => {
    const [a, b] = channelPair();
    const reload = vi.fn();
    const m = createModeMachine({ adapters: () => memory(), reload });
    m.connect(b);
    (a.postMessage as (m: unknown) => void)({ type: 'other' });
    expect(reload).not.toHaveBeenCalled();
    expect(DATA_CHANNEL).toBe('flutepractice-data');
  });
});

describe('app/data', () => {
  it('openData: guest on a fresh database, ready, adapters reachable through run', async () => {
    const r = await openData({}, { dbName: 'data-test-guest', online: true });
    expect(r).toMatchObject({ ok: true, value: { mode: 'guest', device: DEFAULT_DEVICE_SETTINGS } });
    expect(useStorageStore.getState().ready).toBe(true);
    expect(useDataModeStore.getState().mode).toBe('guest');
    expect(await data.run((repos) => repos.settings.get())).toEqual({ ok: true, value: DEFAULT_SETTINGS });
  });

  it('a mode switch bumps the epoch, posts to other tabs and swaps in the memory adapters', async () => {
    await openData({}, { dbName: 'data-test-switch', online: true });
    // Captured, not sent: other test workers must not see it.
    const post = vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => {});
    const before = data.epoch().n;
    data.switchMode('unknown');
    expect(data.epoch()).toEqual({ n: before + 1, mode: 'unknown', userId: null });
    expect(post).toHaveBeenCalledWith({ type: 'mode', epoch: data.epoch() });
    // The memory set starts from the defaults and writes nothing to IndexedDB.
    expect((await data.run((repos) => repos.profiles.put(profile))).ok).toBe(true);
    data.switchMode('guest');
    expect(await data.run((repos) => repos.profiles.list())).toEqual({ ok: true, value: [] });
  });

  it('settling the mode bumps the epoch and stamps the user without telling the other tabs', async () => {
    await openData({}, { dbName: 'data-test-settle', online: true });
    const post = vi.spyOn(BroadcastChannel.prototype, 'postMessage').mockImplementation(() => {});
    const before = data.epoch().n;
    data.settleMode('guest', 'u1');
    expect(data.epoch()).toEqual({ n: before + 1, mode: 'guest', userId: 'u1' });
    expect(post).not.toHaveBeenCalled();
    expect((await data.run((repos) => repos.settings.get())).ok).toBe(true);
  });

  it('suspendData takes the adapters away and puts the same ones back', async () => {
    await openData({}, { dbName: 'data-test-suspend', online: true });
    const repos = data.repos();
    const epoch = data.epoch();
    const restore = suspendData();
    // Swapping adapters within a mode is not a session change: the epoch stays.
    expect(data.epoch()).toBe(epoch);
    expect(useStorageStore.getState().ready).toBe(false);
    expect(await data.run((r) => r.settings.get())).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    restore();
    expect(data.repos()).toBe(repos);
    expect(useStorageStore.getState().ready).toBe(true);
  });
});

const profile: InstrumentProfile = { id: 'p1', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 };

describe('memory adapter set', () => {
  it('is seeded, validates writes and cascades a score delete', async () => {
    const repos: AdapterSet = createMemoryAdapterSet(device, { settings: { ...DEFAULT_SETTINGS, activeProfileId: 'p1' }, profiles: [profile] });
    expect(await repos.profiles.list()).toEqual({ ok: true, value: [profile] });
    expect(await repos.settings.get()).toMatchObject({ ok: true, value: { activeProfileId: 'p1' } });
    expect(await repos.profiles.put({ ...profile, holes: 8 } as never)).toMatchObject({ ok: false, error: { code: 'content.schema' } });

    const score = {
      id: 's1',
      title: 'Bài',
      source: 'musicxml' as const,
      musicXml: '<score-partwise/>',
      transpose: 0,
      originalTempoBpm: 90,
      timeSignature: { beats: 4, beatType: 4 },
      keyFifths: 0,
      importedAt: 1,
    };
    await repos.scores.put(score);
    await repos.songPrefs.patch('s1', { tempoPct: 80 });
    const key = { scoreId: 's1', revision: 1, transpose: 0, parserVersion: 1 };
    const note = { ...key, noteKey: '0:0:0', measureIndex: 0, measureLabel: '1', beatInMeasure: 0, startBeat: 0, durationBeat: 1, passIndex: 0, midi: 74 };
    expect((await repos.expectedNotes.replace(key, [note])).ok).toBe(true);
    expect(await repos.expectedNotes.get({ ...key, revision: 2 })).toEqual({ ok: true, value: null });
    expect((await repos.scores.remove('s1')).ok).toBe(true);
    expect(await repos.scores.get('s1')).toEqual({ ok: true, value: null });
    expect(await repos.songPrefs.list()).toEqual({ ok: true, value: [] });
    expect(await repos.expectedNotes.get(key)).toEqual({ ok: true, value: null });
  });
});
