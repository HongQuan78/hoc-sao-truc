import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { App } from './App';
import { useLibraryStore } from './app/stores/library-store';
import { useProfileStore } from './app/stores/profile-store';
import { useStorageStore } from './app/stores/storage-store';

const setHash = (hash: string) => {
  window.location.hash = hash;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};

afterEach(() => {
  setHash('');
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useStorageStore.setState({ db: null, issue: null });
});

// The cold first import of the lazy Song chunk can outlast findByRole's 1 s under a loaded
// full-suite run; warm it here so React.lazy resolves from the module cache (story 18).
beforeAll(async () => {
  await import('./features/song/SongScreen');
}, 30_000);

describe('App (composition root)', () => {
  it('a song deep link hides the nav and opens the Song screen (unknown id: not found)', async () => {
    useLibraryStore.setState({ scores: [], starters: {}, loaded: true });
    setHash('#/song/x');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Không tìm thấy bài' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.queryAllByRole('navigation')).toHaveLength(0);
    expect(screen.getByRole('link', { name: 'Quay lại' }).getAttribute('href')).toBe('#/library');
  });

  it('highlights the Tuner nav item and renders the Tuner screen', async () => {
    setHash('#/tuner');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Máy đo nốt' })).toBeTruthy();
    const navs = screen.getAllByRole('navigation');
    expect(navs).toHaveLength(2); // rail + bottom bar; CSS shows one per breakpoint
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
    expect(await screen.findByRole('heading', { name: 'Thiết lập' })).toBeTruthy();
    expect(window.location.hash).toBe('#/setup');
  });

  it('waits for profiles before deciding, and stays on the Library once a profile exists', async () => {
    setHash('#/library');
    render(<App />);
    expect(screen.getByText('Đang tải…')).toBeTruthy();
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

  it('a file dropped on any screen opens the Import dialog (EXPERIENCE.md → Drop zone)', async () => {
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
});
