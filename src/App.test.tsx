import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { INITIAL_AUTH_STATE, useAuthStore } from './app/auth';
import { useLibraryStore } from './app/stores/library-store';
import { useProfileStore } from './app/stores/profile-store';
import { useSettingsStore } from './app/stores/settings-store';
import { useStorageStore } from './app/stores/storage-store';
import { resetOfflineToast } from './app/network/online';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from './app/practice/store';
import { usePwaStore } from './app/stores/pwa-store';
import { toast, useToastStore } from './app/toast';
import { DEFAULT_SETTINGS } from './core/schemas';
import { closeData } from './app/data';

const initialPwa = usePwaStore.getState();

const setHash = (hash: string) => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

/** Importing needs an account (story 40). Keeps the rest of the state: signing in must not lose where to return to. */
const signedIn = () => useAuthStore.setState({ status: 'signedIn', user: { id: 'u', email: 'lan@example.com', name: 'Lan' } });

afterEach(() => {
  setHash('');
  useAuthStore.setState(INITIAL_AUTH_STATE);
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  closeData();
  useStorageStore.setState({ issue: null });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS });
  useToastStore.setState({ queue: [], held: false });
  vi.useRealTimers();
});

// The cold first import of the lazy Song chunk can outlast findByRole's 1 s under a loaded
// full-suite run; warm it here so React.lazy resolves from the module cache (story 18).
beforeAll(async () => {
  await import('./features/song/SongScreen');
  await import('./features/library/LibraryScreen');
}, 30_000);

describe('App (composition root)', () => {
  it('a song deep link keeps the top bar ("Bài nhạc" current), shows the not-found state and never scrolls the page', async () => {
    useLibraryStore.setState({ scores: [], starters: {}, loaded: true });
    setHash('#/song/x');
    const { container } = render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Không tìm thấy bài' }, { timeout: 5000 })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(1); // top bar only: the workspace has no bottom bar
    expect(navs[0].querySelector('[aria-current="page"]')?.textContent).toBe('Bài nhạc');
    expect(screen.getByRole('link', { name: 'Về thư viện' }).getAttribute('href')).toBe('#/library');
    expect(container.querySelector('.app-shell')?.getAttribute('data-layout')).toBe('workspace');
    expect(screen.getByRole('link', { name: 'Bỏ qua tới bản nhạc' })).toBeTruthy();
  });

  it('a lesson shows no top bar; Setup shows the lockup only', async () => {
    setHash('#/lesson/nope');
    const { unmount } = render(<App />);
    expect(await screen.findByRole('link', { name: 'Thoát bài học — tiến độ được lưu' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryByRole('banner')).toBeNull();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
    unmount();

    useProfileStore.setState({ profiles: [], loaded: true });
    setHash('#/setup');
    render(<App />);
    expect(await screen.findByTestId('welcome', {}, { timeout: 5000 })).toBeTruthy();
    const banner = screen.getByRole('banner');
    expect(within(banner).getAllByRole('link').map((a) => a.textContent)).toEqual(['Gió Trúc']);
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);

    // Steps 1–3 portal the step progress and "Bỏ qua thiết lập" into the shell's top bar.
    fireEvent.click(screen.getByTestId('welcome-start'));
    expect(within(banner).getByRole('list', { name: 'Các bước thiết lập' })).toBeTruthy();
    expect(within(banner).getByTestId('setup-skip')).toBeTruthy();
  });

  it('the flute chip shows the active tông and holes and deep-links to Settings → Sáo của bạn; "Nhập bài" opens Import', async () => {
    signedIn();
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    useProfileStore.setState({
      profiles: [{ id: 'p', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 }],
      loaded: true,
    });
    // Settings shows its section skeleton until the stores are hydrated (story 33), as boot always does.
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, activeProfileId: 'p' }, loaded: true });
    setHash('#/tuner');
    render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const chip = within(screen.getByRole('banner')).getByRole('link', { name: 'Sáo Rê · 6 lỗ' });
    expect(chip.getAttribute('href')).toBe('#/settings?section=flute');

    await act(async () => fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Nhập bài' })));
    expect(await screen.findByRole('dialog', { name: 'Nhập bài' })).toBeTruthy();
    expect(window.location.hash).toBe('#/tuner');
    await act(async () => useLibraryStore.getState().closeImport());

    await act(async () => setHash('#/settings?section=flute'));
    const heading = await screen.findByRole('heading', { name: 'Sáo của bạn' });
    await act(async () => {});
    expect(document.activeElement).toBe(heading);
  });

  it('highlights the Tuner nav item and renders the Tuner screen', async () => {
    setHash('#/tuner');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Máy đo nốt' })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(2); // top bar + bottom bar; CSS shows one per breakpoint
    for (const nav of navs) {
      const current = nav.querySelector('[aria-current="page"]');
      expect(current?.getAttribute('href')).toBe('#/tuner');
      expect(current?.textContent).toBe('Máy đo nốt');
    }
    await act(async () => {});
  });

  it('#/dev/pitch renders the hidden readout, keeps the nav, and is not linked from it', async () => {
    setHash('#/dev/pitch');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Bật micro' })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(2);
    for (const nav of navs) {
      expect(nav.querySelector('a[href="#/dev/pitch"]')).toBeNull();
      expect(nav.querySelector('[aria-current="page"]')).toBeNull();
    }
    await act(async () => {});
  });

  it('first load with no profile replaces #/library with #/setup (CAP-1)', async () => {
    useProfileStore.setState({ profiles: [], loaded: true });
    setHash('#/library');
    render(<App />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Học thổi sáo trúc, có người nghe cùng bạn.' }, { timeout: 5000 })).toBeTruthy();
    expect(window.location.hash).toBe('#/setup');
    expect(screen.getByTestId('setup').getAttribute('data-step')).toBe('0');
    expect(within(screen.getByRole('banner')).queryByRole('list')).toBeNull(); // lockup only on the Welcome
  });

  it('waits for profiles before deciding, and stays on the Library once a profile exists', async () => {
    setHash('#/library');
    render(<App />);
    expect(screen.getByRole('main').getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('Đang tải…')).toBeNull(); // a skeleton, never bare loading text
    await act(async () => {
      useProfileStore.setState({
        profiles: [{ id: 'p', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 }],
        loaded: true,
      });
    });
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(window.location.hash).toBe('#/library');
  });

  it('other routes are never redirected, even with no profile', async () => {
    useProfileStore.setState({ profiles: [], loaded: true });
    setHash('#/tuner');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Máy đo nốt' })).toBeTruthy();
    expect(window.location.hash).toBe('#/tuner');
    await act(async () => {});
  });

  it('offline: the amber "Ngoại tuyến" chip before the flute chip and the toast once; back online clears both, nothing disabled', async () => {
    resetOfflineToast();
    let onLine = true;
    const spy = vi.spyOn(window.navigator, 'onLine', 'get').mockImplementation(() => onLine);
    const go = (online: boolean) =>
      act(() => {
        onLine = online;
        window.dispatchEvent(new Event(online ? 'online' : 'offline'));
      });
    useStorageStore.setState({ issue: { code: 'storage.write' } });
    useProfileStore.setState({ profiles: [{ id: 'p', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 }], loaded: true });
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, activeProfileId: 'p' }, loaded: true });
    setHash('#/tuner');
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const region = container.ownerDocument.querySelector('.toast-viewport') as HTMLElement;
    expect(screen.queryByTestId('offline-chip')).toBeNull();
    go(false);
    const end = screen.getByRole('banner').querySelector('.app-top-bar__end')!;
    expect(end.firstElementChild).toBe(screen.getByTestId('offline-chip'));
    expect(screen.getByTestId('offline-chip').textContent).toBe('Ngoại tuyến');
    expect(region.textContent).toContain('Bạn đang ngoại tuyến.');
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Nhập bài' }).hasAttribute('disabled')).toBe(false);
    go(true);
    expect(screen.queryByTestId('offline-chip')).toBeNull();
    expect(region.textContent).toBe('');
    go(false);
    expect(screen.getByTestId('offline-chip')).toBeTruthy();
    expect(region.textContent).toBe(''); // once per session
    spy.mockRestore();
  });

  it('storage blocked or superseded dims the content and makes it inert until reload; other storage issues show the bar only', async () => {
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    setHash('#/library');
    const { unmount } = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    const bar = screen.getByRole('alert');
    expect(bar.getAttribute('data-code')).toBe('storage.blocked');
    expect(within(bar).getByRole('button', { name: 'Tải lại trang' })).toBeTruthy();
    expect(document.getElementById('main')!.hasAttribute('inert')).toBe(true);
    unmount();
    useStorageStore.setState({ issue: { code: 'storage.version' } });
    const second = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.version');
    expect(document.getElementById('main')!.hasAttribute('inert')).toBe(true);
    second.unmount();
    useStorageStore.setState({ issue: { code: 'storage.write' } });
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write');
    expect(document.getElementById('main')!.hasAttribute('inert')).toBe(false);
  });

  it('the update toast in the viewport: sticky past 5s, "Tải lại" leaves it open, "Để sau" sets dismissed', async () => {
    useStorageStore.setState({ issue: { code: 'storage.write' } });
    setHash('#/tuner');
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const region = container.ownerDocument.querySelector('.toast-viewport') as HTMLElement;
    vi.useFakeTimers();
    const updateSW = vi.fn().mockResolvedValue(undefined);
    act(() => usePwaStore.getState().setNeedRefresh(updateSW));
    expect(region.textContent).toContain('Đã có phiên bản mới.');
    expect(within(region).getByRole('button', { name: 'Để sau' })).toBeTruthy();
    act(() => vi.advanceTimersByTime(5000));
    expect(region.textContent).toContain('Đã có phiên bản mới.');
    await act(async () => fireEvent.click(within(region).getByRole('button', { name: 'Tải lại' })));
    expect(updateSW).toHaveBeenCalledWith(true);
    expect(region.textContent).toContain('Đã có phiên bản mới.');
    act(() => fireEvent.click(within(region).getByRole('button', { name: 'Để sau' })));
    expect(usePwaStore.getState().dismissed).toBe(true);
    expect(region.textContent).toBe('');
    usePwaStore.setState(initialPwa, true);
  });

  it('a toast waits while a practice run is running, and shows when it ends', async () => {
    useStorageStore.setState({ issue: { code: 'storage.write' } });
    setHash('#/tuner');
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const region = container.ownerDocument.querySelector('.toast-viewport') as HTMLElement;
    act(() => usePracticeStore.setState({ status: 'running' }));
    act(() => void toast.show({ message: 'Đã thêm bài.' }));
    expect(region.textContent).toBe('');
    act(() => usePracticeStore.setState({ status: 'finished' }));
    expect(region.textContent).toContain('Đã thêm bài.');
    usePracticeStore.setState(INITIAL_PRACTICE_STATE);
  });

  it('with a storage issue and no profile, the Library shows (no redirect) beside the storage notice', async () => {
    useStorageStore.setState({ issue: { code: 'storage.version' } });
    useProfileStore.setState({ profiles: [], loaded: true });
    setHash('#/library');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(window.location.hash).toBe('#/library');
    expect(screen.getByRole('alert').textContent).toContain('Tải lại trang');
  });

  it('a blocked open (profiles never load) does not hold the Library in loading', async () => {
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    setHash('#/library');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Bài nhạc' })).toBeTruthy();
    expect(screen.queryByText('Đang tải…')).toBeNull();
  });

  it('a guest who imports, by button or by drop, gets the sign-in prompt on the same screen', async () => {
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    setHash('#/tuner');
    render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    expect(screen.queryByRole('dialog')).toBeNull();
    await act(async () => fireEvent.click(within(screen.getByRole('banner')).getByRole('button', { name: 'Nhập bài' })));
    const prompt = await screen.findByRole('dialog', { name: 'Đăng nhập để lưu bài' });
    fireEvent.click(within(prompt).getByRole('button', { name: 'Để sau' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [new File(['x'], 'song.mid')] } });
    await act(async () => void window.dispatchEvent(drop));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Đăng nhập để lưu bài' })).getByRole('button', { name: 'Đăng nhập bằng email' }));
    act(() => void window.dispatchEvent(new HashChangeEvent('hashchange')));
    expect(await screen.findByTestId('auth-signin')).toBeTruthy();
    expect(within(screen.getByRole('banner')).getAllByRole('link').map((a) => a.textContent)).toEqual(['Gió Trúc']);

    // Signed in: back on the starting route, and the import is not replayed.
    await act(async () => signedIn());
    expect(await screen.findByRole('heading', { name: 'Máy đo nốt' })).toBeTruthy();
    expect(window.location.hash).toBe('#/tuner');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a file dropped on any screen opens the Import dialog (EXPERIENCE.md → Drop zone)', async () => {
    signedIn();
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    setHash('#/tuner');
    render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const drag = (type: string, files: File[] = []) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(e, 'dataTransfer', { value: { types: ['Files'], files } });
      return e;
    };
    act(() => {
      window.dispatchEvent(drag('dragenter'));
    });
    expect(screen.getByText('Thả file vào đây để nhập bài')).toBeTruthy();
    await act(async () => {
      window.dispatchEvent(drag('drop', [new File(['MThd'], 'song.mid') /* a .mid is read (CAP-4); these 4 bytes are not a valid SMF */]));
    });
    expect(await screen.findByRole('dialog', { name: 'Nhập bài' })).toBeTruthy();
    expect(await screen.findByText('File bị hỏng hoặc không đọc được')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Chọn file khác' })).toBeTruthy();
    await act(async () => useLibraryStore.getState().closeImport());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a screen chunk that fails to load reaches the ErrorBoundary', async () => {
    vi.resetModules();
    vi.doMock('./features/dev-pitch/DevPitchScreen', () => {
      throw new Error('chunk failed');
    });
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { App: FreshApp } = await import('./App');
      const { ErrorBoundary } = await import('./app/error-boundary');
      setHash('#/dev/pitch');
      render(
        <ErrorBoundary>
          <FreshApp />
        </ErrorBoundary>,
      );
      expect(await screen.findByRole('heading', { level: 1, name: 'Có lỗi khi mở trang này.' }, { timeout: 5000 })).toBeTruthy();
    } finally {
      spy.mockRestore();
      vi.doUnmock('./features/dev-pitch/DevPitchScreen');
      vi.resetModules();
    }
  });

  it('the page skeleton appears only after 150ms of loading and stays 300ms once shown', async () => {
    vi.useFakeTimers();
    setHash('#/library');
    render(<App />); // profiles not loaded: the first-run check holds the Library
    const skeleton = () => screen.queryByTestId('page-skeleton');
    await act(async () => vi.advanceTimersByTime(149));
    expect(skeleton()).toBeNull();
    await act(async () => vi.advanceTimersByTime(1));
    expect(skeleton()).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(50));
    await act(async () => {
      useProfileStore.setState({
        profiles: [{ id: 'p', name: 'Sáo Rê', fluteType: 'sao-truc', tong: 'D', holes: 6, a4Hz: 440 }],
        loaded: true,
      });
    });
    await act(async () => vi.advanceTimersByTime(249));
    expect(skeleton()).not.toBeNull();
    await act(async () => vi.advanceTimersByTime(1));
    expect(skeleton()).toBeNull();
    expect(screen.getByRole('heading', { level: 1, name: 'Bài nhạc' })).toBeTruthy();
  });

  it('toasts from the store show one at a time in the polite region; the action runs and dismisses', async () => {
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    setHash('#/tuner');
    const { container } = render(<App />);
    await screen.findByRole('heading', { name: 'Máy đo nốt' });
    const region = container.ownerDocument.querySelector('.toast-viewport') as HTMLElement;
    expect(region.getAttribute('aria-live')).toBe('polite');

    vi.useFakeTimers();
    const run = vi.fn();
    act(() => {
      toast.show({ message: 'Đã nhập bài.' });
      toast.show({ message: 'Có bản mới.', action: { label: 'Tải lại', run } });
    });
    expect(region.textContent).toContain('Đã nhập bài.');
    expect(region.textContent).not.toContain('Có bản mới.');
    act(() => vi.advanceTimersByTime(5000));
    expect(region.textContent).not.toContain('Đã nhập bài.');
    expect(region.textContent).toContain('Có bản mới.');
    fireEvent.click(within(region).getByRole('button', { name: 'Tải lại' }));
    expect(run).toHaveBeenCalledOnce();
    expect(region.textContent).toBe('');
    await act(async () => {});
  });
});
