import 'fake-indexeddb/auto';
import { render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeData, data } from '../../app/data';
import { useFirstRunRedirect } from '../../app/router/first-run';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { DEFAULT_DEVICE_SETTINGS, DEFAULT_SETTINGS } from '../../core/schemas';
import { LibraryScreen } from './LibraryScreen';

let counter = 0;

/** A device last used signed in, booting offline: the `unknown` data mode (AD-8). */
async function bootOfflineAccount() {
  const name = `offline-account-test-${++counter}`;
  await bootStorage(name);
  await data.run((repos) => repos.device.put({ ...DEFAULT_DEVICE_SETTINGS, lastSignedIn: true }));
  closeData();
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, prefs: {}, loaded: false });
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await bootStorage(name);
}

beforeEach(async () => {
  await bootOfflineAccount();
});

afterEach(() => {
  closeData();
  vi.restoreAllMocks();
});

describe('Library in the offline unknown mode (AD-8)', () => {
  it('shows the starters and, in place of the learner\'s songs, the needs-network notice', async () => {
    expect(data.mode()).toBe('unknown');
    render(<LibraryScreen />);
    expect(await screen.findByTestId('library-offline-mine')).toBeTruthy();
    expect(screen.getByText('Bài của bạn cần kết nối mạng. Bài mẫu, Máy đo nốt và Nhạc lý vẫn dùng được.')).toBeTruthy();
    expect(screen.getAllByTestId('song-card').length).toBe(Object.keys(useLibraryStore.getState().starters).length);
    expect(screen.queryByText('Nhập bài khác')).toBeNull();
    // Import is hidden: it could only save to memory, behind the notice.
    expect(screen.queryByTestId('library-drop-hint')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Nhập bài' })).toBeNull();
  });

  it('first-run setup is suppressed', () => {
    // Even with no profile at all, unknown mode never redirects to Setup.
    useProfileStore.setState({ profiles: [], loaded: true });
    const { result } = renderHook(() => useFirstRunRedirect({ name: 'library', params: {}, layout: 'page' } as never));
    expect(result.current).toBe(false);
  });
});
