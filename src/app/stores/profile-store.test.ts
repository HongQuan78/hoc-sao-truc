import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb } from '../../adapters/storage/db';
import { createProfileRepo } from '../../adapters/storage/profile-repo';
import { createSettingsRepo } from '../../adapters/storage/settings-repo';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { SAVE_FAILED_KEY } from '../toast/save-failed';
import { useToastStore } from '../toast/toast-store';
import { useProfileStore } from './profile-store';
import { useSettingsStore } from './settings-store';
import { useStorageStore } from './storage-store';

let counter = 0;

async function freshDb() {
  const r = await openDb({}, `profile-store-test-${++counter}`);
  if (!r.ok) throw new Error('open failed');
  useStorageStore.setState({ db: r.value, issue: null });
  return r.value;
}

beforeEach(async () => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: true });
  useProfileStore.setState({ profiles: [], loaded: true });
  await freshDb();
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null, issue: null });
  useToastStore.setState({ queue: [], held: false });
  vi.restoreAllMocks();
});

const toasts = () => useToastStore.getState().queue;
const flush = () => new Promise((r) => setTimeout(r, 0));

const D = { name: 'Sáo Rê', tong: 'D', holes: 6 } as const;
const G = { name: 'Sáo Sol', tong: 'G', holes: 6 } as const;

describe('profile store + repo (AD-4, AD-8)', () => {
  it('create persists the profile at A4 440 and makes it active', async () => {
    const r = await useProfileStore.getState().create(D);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value).toMatchObject({ name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(r.value.id);

    const db = useStorageStore.getState().db!;
    expect((await createProfileRepo(db).list()).ok && (await createProfileRepo(db).list())).toMatchObject({ value: [r.value] });
    const stored = await createSettingsRepo(db).get();
    expect(stored.ok && stored.value.activeProfileId).toBe(r.value.id);
  });

  it('create with activate: false leaves the active profile alone', async () => {
    const d = await useProfileStore.getState().create(D);
    await useProfileStore.getState().create(G, { activate: false });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(d.ok && d.value.id);
    expect(useProfileStore.getState().profiles.map((p) => p.name)).toEqual(['Sáo Rê', 'Sáo Sol']);
  });

  it('rename, A4 (clamped to 438–445 in 0.5 steps) and activate persist', async () => {
    const d = await useProfileStore.getState().create(D);
    const g = await useProfileStore.getState().create(G);
    if (!d.ok || !g.ok) throw new Error('create failed');
    const s = useProfileStore.getState();
    await s.rename(d.value.id, '  Sáo tre  ');
    await s.setA4(d.value.id, 443);
    await s.setA4(g.value.id, 450);
    await s.activate(d.value.id);
    const db = useStorageStore.getState().db!;
    const list = await createProfileRepo(db).list();
    const byId = Object.fromEntries((list.ok ? list.value : []).map((p) => [p.id, p]));
    expect(byId[d.value.id]).toMatchObject({ name: 'Sáo tre', a4Hz: 443 });
    expect(byId[g.value.id].a4Hz).toBe(445);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(d.value.id);
  });

  it('rejects an empty name through the schema and keeps the old one', async () => {
    const d = await useProfileStore.getState().create(D);
    if (!d.ok) throw new Error();
    const r = await useProfileStore.getState().rename(d.value.id, '   ');
    expect(r).toMatchObject({ ok: false, error: { code: 'content.schema' } });
    expect(useProfileStore.getState().profiles[0].name).toBe('Sáo Rê');
  });

  it('the last profile cannot be deleted; deleting the active one activates another', async () => {
    const d = await useProfileStore.getState().create(D);
    if (!d.ok) throw new Error();
    expect((await useProfileStore.getState().remove(d.value.id)).ok).toBe(false);
    expect(useProfileStore.getState().profiles).toHaveLength(1);

    const g = await useProfileStore.getState().create(G);
    if (!g.ok) throw new Error();
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(g.value.id);
    expect((await useProfileStore.getState().remove(g.value.id)).ok).toBe(true);
    expect(useProfileStore.getState().profiles.map((p) => p.id)).toEqual([d.value.id]);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(d.value.id);
    const list = await createProfileRepo(useStorageStore.getState().db!).list();
    expect(list.ok && list.value.map((p) => p.id)).toEqual([d.value.id]);
  });

  it('a failed write returns storage.write and leaves the store unchanged', async () => {
    const db = useStorageStore.getState().db!;
    const put = vi.spyOn(db.InstrumentProfile, 'put').mockRejectedValueOnce(new Error('QuotaExceededError'));
    const r = await useProfileStore.getState().create(D);
    expect(r).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(useProfileStore.getState().profiles).toEqual([]);
    expect(useSettingsStore.getState().settings.activeProfileId).toBeNull();
    // One save-failed toast; "Thử lại" writes the same row again.
    expect(toasts().map((t) => t.key)).toEqual([SAVE_FAILED_KEY]);
    const calls = put.mock.calls.length;
    toasts()[0].action!.run();
    await flush();
    await vi.waitFor(() => expect(put.mock.calls.length).toBe(calls + 1));
    expect(put.mock.calls.at(-1)?.[0]).toMatchObject({ name: 'Sáo Rê', tong: 'D' });
    await vi.waitFor(() => expect(toasts()).toHaveLength(0));
    expect(useProfileStore.getState().profiles.map((p) => p.name)).toEqual(['Sáo Rê']);
  });

  it('without a database every write is storage.write, never a throw', async () => {
    useStorageStore.getState().db?.close();
    useStorageStore.setState({ db: null });
    expect(await useProfileStore.getState().create(D)).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(await useSettingsStore.getState().update({ largeText: true })).toMatchObject({ ok: false, error: { code: 'storage.write' } });
  });

  it('settings update validates before writing', async () => {
    const bad = await useSettingsStore.getState().update({ language: 'fr' as never });
    expect(bad.ok).toBe(false);
    expect(useSettingsStore.getState().settings.language).toBe('vi');
    const good = await useSettingsStore.getState().update({ largeText: true });
    expect(good.ok).toBe(true);
    expect(useSettingsStore.getState().settings.largeText).toBe(true);
  });

  it('a failed Settings write returns storage.write from update and activate, leaving the store unchanged', async () => {
    const d = await useProfileStore.getState().create(D);
    const g = await useProfileStore.getState().create(G, { activate: false });
    if (!d.ok || !g.ok) throw new Error();
    const db = useStorageStore.getState().db!;
    const before = useSettingsStore.getState().settings;

    vi.spyOn(db.Settings, 'put').mockRejectedValueOnce(new Error('disk'));
    expect(await useSettingsStore.getState().update({ largeText: true })).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(useSettingsStore.getState().settings).toBe(before);

    vi.spyOn(db.Settings, 'put').mockRejectedValueOnce(new Error('disk'));
    expect(await useProfileStore.getState().activate(g.value.id)).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(d.value.id);
  });

  it('a failed delete returns storage.write and the profile is still listed', async () => {
    const d = await useProfileStore.getState().create(D);
    const g = await useProfileStore.getState().create(G, { activate: false });
    if (!d.ok || !g.ok) throw new Error();
    const del = vi.spyOn(useStorageStore.getState().db!.InstrumentProfile, 'delete').mockRejectedValueOnce(new Error('disk'));
    expect(await useProfileStore.getState().remove(g.value.id)).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(useProfileStore.getState().profiles.map((p) => p.id)).toContain(g.value.id);
    const stored = await createProfileRepo(useStorageStore.getState().db!).list();
    expect(stored.ok && stored.value.map((p) => p.id)).toContain(g.value.id);
    // One save-failed toast; "Thử lại" runs the same delete again.
    expect(toasts().map((t) => t.key)).toEqual([SAVE_FAILED_KEY]);
    toasts()[0].action!.run();
    await vi.waitFor(() => expect(useProfileStore.getState().profiles.map((p) => p.id)).toEqual([d.value.id]));
    expect(del).toHaveBeenLastCalledWith(g.value.id);
    await vi.waitFor(() => expect(toasts()).toHaveLength(0));
  });

  it('a failed move of the active pointer: the toast retries the whole delete, not just the pointer', async () => {
    const d = await useProfileStore.getState().create(D);
    const g = await useProfileStore.getState().create(G);
    if (!d.ok || !g.ok) throw new Error();
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(g.value.id);
    vi.spyOn(useStorageStore.getState().db!.Settings, 'put').mockRejectedValueOnce(new Error('disk'));
    expect(await useProfileStore.getState().remove(g.value.id)).toMatchObject({ ok: false, error: { code: 'storage.write' } });
    expect(useProfileStore.getState().profiles.map((p) => p.id)).toContain(g.value.id);
    expect(toasts()).toHaveLength(1);
    toasts()[0].action!.run();
    await vi.waitFor(() => expect(useProfileStore.getState().profiles.map((p) => p.id)).toEqual([d.value.id]));
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(d.value.id);
    await vi.waitFor(() => expect(toasts()).toHaveLength(0));
  });

  it('stepA4 queues quick steps so each one counts', async () => {
    const d = await useProfileStore.getState().create(D);
    if (!d.ok) throw new Error();
    const s = useProfileStore.getState();
    await Promise.all([s.stepA4(d.value.id, 0.5), s.stepA4(d.value.id, 0.5), s.stepA4(d.value.id, 0.5)]);
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(441.5);
  });
});
