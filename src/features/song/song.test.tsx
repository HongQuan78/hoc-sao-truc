import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_AUTH_STATE, useAuthStore } from '../../app/auth';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { SongScreen } from './SongScreen';
import { closeData } from '../../app/data';

/** The renderer is mocked at the adapter boundary: jsdom can't lay a sheet out. */
const renderer = vi.hoisted(() => ({
  render: vi.fn(),
  keyAt: vi.fn(),
  elementFor: vi.fn(),
  measureElementFor: vi.fn(),
  noteAtPoint: vi.fn(),
  drawnNotes: vi.fn(() => []),
  dispose: vi.fn(),
  create: vi.fn(),
}));

/** Tone is mocked at the voices adapter; the engine runs on a fake AudioContext (no mic). */
const voices = vi.hoisted(() => ({
  playNote: vi.fn(),
  click: vi.fn(),
  stopAll: vi.fn(),
  dispose: vi.fn(),
  create: vi.fn(),
}));

vi.mock('../../adapters/audio/voices', () => ({
  createVoices: (...args: unknown[]) => voices.create(...args),
}));

vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: (...args: unknown[]) => renderer.create(...args),
}));

const ok = <T,>(value: T) => ({ ok: true as const, value });

let counter = 0;
let dbName = '';

beforeEach(async () => {
  useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedIn', user: { id: 'u', email: 'lan@example.com', name: 'Lan' } });
  renderer.render.mockImplementation(async () => ok(undefined));
  renderer.create.mockImplementation(async () =>
    ok({
      render: renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: renderer.keyAt,
      elementFor: renderer.elementFor,
      measureElementFor: renderer.measureElementFor,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: renderer.noteAtPoint,
      drawnNotes: renderer.drawnNotes,
      dispose: renderer.dispose,
    }),
  );
  renderer.elementFor.mockReturnValue(null);
  renderer.measureElementFor.mockReturnValue(null);
  renderer.noteAtPoint.mockReturnValue(null);
  voices.create.mockImplementation(async () =>
    ok({ playNote: voices.playNote, click: voices.click, stopAll: voices.stopAll, dispose: voices.dispose }),
  );
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  dbName = `song-ui-test-${++counter}`;
  await bootStorage(dbName);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useAuthStore.setState(INITIAL_AUTH_STATE);
  closeData();
});

const lastXml = (): string => renderer.render.mock.calls.at(-1)?.[0] as string;
const lyricTexts = (xml: string): string[] => [...xml.matchAll(/<lyric number="(\d)"><syllabic>single<\/syllabic><text>([^<]*)<\/text>/g)].map((m) => `${m[1]}:${m[2]}`);

async function openSong(id = 'starter:trong-com') {
  render(<SongScreen params={{ id }} />);
  await waitFor(() => expect(renderer.render).toHaveBeenCalled());
}

describe('Song screen (CAP-6)', () => {
  it('starter song: title, labelled sheet group, names and diagrams under the melody', async () => {
    await openSong();
    expect(screen.getByRole('heading', { name: 'Trống cơm' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Bản nhạc: Trống cơm' })).toBeTruthy();
    const lyrics = lyricTexts(lastXml());
    expect(lyrics.length).toBeGreaterThan(0);
    expect(lyrics.filter((l) => l.startsWith('1:')).every((l) => /^1:(Đô|Rê|Mi|Fa|Sol|La|Si)/.test(l))).toBe(true);
    // The diagram line is a placeholder slot the overlay draws on: fingering is never typed (●○◐).
    expect(lyrics.filter((l) => l.startsWith('2:')).every((l) => /^2:(_{6}|—)$/.test(l))).toBe(true);
    expect(lastXml()).not.toMatch(/[●○◐]/);
    expect(renderer.render.mock.calls.at(-1)?.[1]).toEqual({ staff: expect.any(String), label: expect.any(String), line: expect.any(String), meta: expect.any(String) });
    await waitFor(() => expect(screen.queryByTestId('sheet-skeleton')).toBeNull());
    expect(screen.getByRole('radio', { name: 'Đô Rê Mi' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Thế bấm' }).getAttribute('aria-checked')).toBe('true');
    expect(screen.getByRole('switch', { name: 'Tên thế bấm' }).getAttribute('aria-checked')).toBe('false');
  });

  it('style Đô Rê Mi → C D E → Tắt re-renders without a reload, and survives a reload', async () => {
    await openSong();
    const calls = renderer.render.mock.calls.length;
    fireEvent.click(screen.getByRole('radio', { name: 'C D E' }));
    await waitFor(() => expect(renderer.render.mock.calls.length).toBeGreaterThan(calls));
    expect(useSettingsStore.getState().settings.naming.style).toBe('letter');
    expect(lyricTexts(lastXml()).filter((l) => l.startsWith('1:')).every((l) => /^1:[A-G]/.test(l))).toBe(true);

    fireEvent.click(screen.getByRole('radio', { name: 'Tắt' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.naming.style).toBe('off'));
    await waitFor(() => expect(lyricTexts(lastXml()).every((l) => /^1:(_{6}|—)$/.test(l))).toBe(true));
    expect(screen.getByRole('radio', { name: 'Tắt' }).getAttribute('aria-checked')).toBe('true');
    expect(renderer.create).toHaveBeenCalledTimes(1);

    // App reload: a fresh boot reads the stored choice back.
    closeData();
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    await act(() => bootStorage(dbName));
    expect(useSettingsStore.getState().settings.naming.style).toBe('off');
  });

  it('"Thế bấm" off drops the diagram line; "Tên thế bấm" adds the fingering-name line', async () => {
    await openSong();
    fireEvent.click(screen.getByRole('switch', { name: 'Thế bấm' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.naming.holeDiagram).toBe(false));
    await waitFor(() => expect(lastXml()).not.toMatch(/_{6}/));
    expect(lyricTexts(lastXml()).every((l) => l.startsWith('1:'))).toBe(true);

    fireEvent.click(screen.getByRole('switch', { name: 'Tên thế bấm' }));
    await waitFor(() => expect(lyricTexts(lastXml()).some((l) => l.startsWith('2:'))).toBe(true));
    expect(screen.getByRole('switch', { name: 'Tên thế bấm' }).getAttribute('aria-checked')).toBe('true');
  });

  it('fast taps compose: queued writes each start from the previous result', async () => {
    await openSong();
    fireEvent.click(screen.getByRole('switch', { name: 'Thế bấm' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Thế bấm' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Tên thế bấm' }));
    fireEvent.click(screen.getByRole('radio', { name: 'C D E' }));
    await waitFor(() => expect(useSettingsStore.getState().settings.naming.style).toBe('letter'));
    expect(useSettingsStore.getState().settings.naming).toMatchObject({ holeDiagram: true, fingeringNames: true, style: 'letter' });
  });

  it('re-renders with the new token colours when the theme changes', async () => {
    const root = document.documentElement;
    await openSong();
    root.style.setProperty('--color-staff-ink', '#D5DEE3');
    root.style.setProperty('--color-staff-label', '#E6EEF2');
    root.style.setProperty('--color-staff-line', '#8B93A1');
    root.style.setProperty('--color-staff-meta', '#9AA1AD');
    try {
      await act(async () => {
        root.dataset.theme = 'dark';
      });
      await waitFor(() => expect(renderer.render.mock.calls.at(-1)?.[1]).toEqual({ staff: '#D5DEE3', label: '#E6EEF2', line: '#8B93A1', meta: '#9AA1AD' }));
    } finally {
      root.style.removeProperty('--color-staff-ink');
      for (const t of ['--color-staff-label', '--color-staff-line', '--color-staff-meta']) root.style.removeProperty(t);
      delete root.dataset.theme;
    }
  });

  it('re-renders the diagram and fingering-name lines when the active flute changes', async () => {
    await act(() => useSettingsStore.getState().update({ naming: { ...DEFAULT_SETTINGS.naming, fingeringNames: true } }));
    await openSong();
    await waitFor(() => expect(lyricTexts(lastXml()).some((l) => l.startsWith('3:'))).toBe(true));
    const fingering = (xml: string) => lyricTexts(xml).filter((l) => !l.startsWith('1:'));
    const before = fingering(lastXml());
    await act(async () => {
      await useProfileStore.getState().create({ name: 'Sáo Sol', tong: 'G', holes: 6 });
    });
    await waitFor(() => expect(fingering(lastXml())).not.toEqual(before));
    expect(renderer.create).toHaveBeenCalledTimes(1);
  });

  it('a failed settings write keeps the previous render and shows the error', async () => {
    await openSong();
    await waitFor(() => expect(screen.queryByTestId('sheet-skeleton')).toBeNull());
    const calls = renderer.render.mock.calls.length;
    closeData();
    fireEvent.click(screen.getByRole('radio', { name: 'C D E' }));
    expect(await screen.findByText('Chưa lưu được')).toBeTruthy();
    expect(useSettingsStore.getState().settings.naming.style).toBe('solfege');
    expect(renderer.render.mock.calls.length).toBe(calls);
    expect(renderer.dispose).not.toHaveBeenCalled();
  });

  it('unknown id: the not-found empty state with "Về thư viện", "Nhập bài" and the visible starter songs', async () => {
    render(<SongScreen params={{ id: 'nope' }} />);
    const state = screen.getByTestId('song-not-found');
    expect(screen.getByRole('heading', { level: 1, name: 'Không tìm thấy bài' })).toBeTruthy();
    expect(state.textContent).toContain('Bài này không có trong thư viện của bạn. Có thể bài đã bị xoá, hoặc đường dẫn chưa đúng.');
    expect(screen.getByRole('link', { name: 'Về thư viện' }).getAttribute('href')).toBe('#/library');
    fireEvent.click(screen.getByRole('button', { name: 'Nhập bài' }));
    expect(useLibraryStore.getState().importRequest.open).toBe(true);
    const starters = useLibraryStore.getState().starters;
    const links = within(screen.getByRole('navigation', { name: 'Hoặc mở một bài mẫu' })).getAllByRole('link');
    expect(links).toHaveLength(Math.min(3, Object.keys(starters).length));
    expect(links[0].getAttribute('href')).toBe(`#/song/${encodeURIComponent(Object.keys(starters)[0])}`);
    expect(renderer.create).not.toHaveBeenCalled();
  });

  it('unknown id with every starter hidden: no "Hoặc mở một bài mẫu" row', async () => {
    for (const id of Object.keys(useLibraryStore.getState().starters)) await useLibraryStore.getState().setHidden(id, true);
    render(<SongScreen params={{ id: 'nope' }} />);
    expect(screen.getByTestId('song-not-found')).toBeTruthy();
    expect(screen.queryByText('Hoặc mở một bài mẫu')).toBeNull();
  });

  it('shows a loading state until the library is loaded', () => {
    useLibraryStore.setState({ loaded: false });
    render(<SongScreen params={{ id: 'starter:trong-com' }} />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Đang mở bài');
    expect(screen.getByTestId('song-loading').getAttribute('aria-busy')).toBe('true');
    // The dock is there but disabled until the song is ready.
    expect(screen.getByRole('button', { name: 'Phát' }).hasAttribute('disabled')).toBe(true);
  });

  it('OSMD failure: the sheet.render error card with "Về thư viện", nothing thrown', async () => {
    renderer.render.mockImplementation(async () => ({ ok: false as const, error: { code: 'sheet.render' as const, detail: 'boom' } }));
    await openSong();
    expect(await screen.findByText('Chưa vẽ được bản nhạc')).toBeTruthy();
    const card = screen.getByTestId('sheet-error');
    expect(card.getAttribute('role')).toBe('alert');
    expect(card.getAttribute('data-code')).toBe('sheet.render');
    expect(within(card).getByRole('button', { name: 'Thử tải lại' })).toBeTruthy();
    expect(within(card).getByRole('link', { name: 'Về thư viện' }).getAttribute('href')).toBe('#/library');
    // A failed copy says so in the card.
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText: () => Promise.reject(new Error('no')) } });
    await act(async () => fireEvent.click(within(card).getByRole('button', { name: 'Sao chép thông tin lỗi' })));
    expect(within(card).getByText('Không sao chép được. Hãy thử lại.')).toBeTruthy();
    vi.unstubAllGlobals();
    // The dock and the panel stay usable around the card.
    expect(screen.getByRole('toolbar')).toBeTruthy();
  });

  it('malformed stored XML: the error card without calling the renderer', async () => {
    useLibraryStore.setState((s) => ({ scores: s.scores.map((x) => (x.id === 'starter:trong-com' ? { ...x, musicXml: '<score-partwise><oops' } : x)) }));
    render(<SongScreen params={{ id: 'starter:trong-com' }} />);
    expect(await screen.findByText('Chưa vẽ được bản nhạc')).toBeTruthy();
    expect(renderer.render).not.toHaveBeenCalled();
  });

  it('disposes the renderer on unmount', async () => {
    const view = render(<SongScreen params={{ id: 'starter:trong-com' }} />);
    await waitFor(() => expect(renderer.render).toHaveBeenCalled());
    view.unmount();
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
  });
});
