import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { useSettingsStore } from '../stores/settings-store';
import { useStorageStore } from '../stores/storage-store';
import { reportSaveFailed, SAVE_FAILED_KEY } from './save-failed';
import { useToastStore } from './toast-store';
import { closeData, data, openData } from '../data';

const queue = () => useToastStore.getState().queue;
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  useToastStore.setState({ queue: [], held: false });
  closeData();
  useStorageStore.setState({ issue: null });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
});

describe('reportSaveFailed (story 34)', () => {
  it('shows one sticky "Chưa lưu được" toast with "Thử lại"; a successful retry dismisses it', async () => {
    const retry = vi.fn(async () => ({ ok: true }));
    reportSaveFailed(retry);
    expect(queue()).toHaveLength(1);
    const item = queue()[0];
    expect(item).toMatchObject({ key: SAVE_FAILED_KEY, sticky: true, tone: 'error' });
    expect(`${item.message} ${item.detail}`).toBe('Chưa lưu được. Hãy thử lại. Nếu vẫn chưa được, bạn tải lại trang nhé.');
    expect(item.action?.label).toBe('Thử lại');
    item.action!.run();
    await flush();
    expect(retry).toHaveBeenCalledOnce();
    expect(queue()).toHaveLength(0);
  });

  it('a failed retry, or a second failure, keeps a single toast', async () => {
    const retry = vi.fn(async () => ({ ok: false }));
    reportSaveFailed(retry);
    reportSaveFailed(retry);
    expect(queue()).toHaveLength(1);
    const firstId = queue()[0].id;
    queue()[0].action!.run();
    await flush();
    expect(retry).toHaveBeenCalledOnce();
    expect(queue()).toHaveLength(1);
    expect(queue()[0].key).toBe(SAVE_FAILED_KEY);
    // A new toast (new id), so it remounts and is announced again.
    expect(queue()[0].id).not.toBe(firstId);
  });

  it('stays quiet while the storage bar explains a blocked database', () => {
    useStorageStore.setState({ issue: appError('storage.blocked') });
    reportSaveFailed(async () => ({ ok: true }));
    expect(queue()).toHaveLength(0);
  });

  it('a failed settings write raises it, and "Thử lại" re-runs that write', async () => {
    closeData();
    useStorageStore.setState({ issue: null });
    const r = await useSettingsStore.getState().update({ address: 'bac' });
    expect(!r.ok && r.error.code).toBe('storage.write');
    expect(queue()).toHaveLength(1);
    const update = vi.spyOn(useSettingsStore.getState(), 'update');
    queue()[0].action!.run();
    await flush();
    expect(update).toHaveBeenCalledWith({ address: 'bac' });
    // Still failing (no database): one toast, not two.
    expect(queue()).toHaveLength(1);
  });

  it('a settings write dropped by a data-mode switch (auth.sessionChanged) is not toasted (story 37)', async () => {
    const opened = await openData({}, { dbName: `save-failed-epoch-${Date.now()}`, online: true });
    expect(opened.ok).toBe(true);
    const repos = data.repos()!;
    const put = repos.settings.put;
    // The mode switches while the write is in flight.
    vi.spyOn(repos.settings, 'put').mockImplementation(async (next) => {
      data.switchMode('unknown');
      return put(next);
    });
    const r = await useSettingsStore.getState().update({ address: 'bac' });
    expect(!r.ok && r.error.code).toBe('auth.sessionChanged');
    expect(queue()).toHaveLength(0);
  });
});
