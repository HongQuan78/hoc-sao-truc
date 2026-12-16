import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearErrorCodes, recentErrorCodes } from '../../app/error-boundary/diagnostics';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, transport, useTransportStore } from '../../app/transport';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { tempoBpm } from '../../core/timing';
import { SongScreen } from './SongScreen';

/** The sheet renderer and the Tone voices are mocked at the adapter boundary. */
const renderer = vi.hoisted(() => ({
  render: vi.fn(),
  noteAtPoint: vi.fn(),
  dispose: vi.fn(),
}));
const voices = vi.hoisted(() => ({ playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn(), create: vi.fn() }));

vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: async () => ({
    ok: true,
    value: {
      render: renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: () => null,
      measureElementFor: () => null,
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: renderer.noteAtPoint,
      drawnNotes: () => [],
      dispose: renderer.dispose,
    },
  }),
}));
vi.mock('../../adapters/audio/voices', () => ({
  createVoices: (...args: unknown[]) => voices.create(...args),
}));

/** A running AudioContext stand-in: the engine creates it on the play gesture. */
class FakeAudioContext extends EventTarget {
  /** The engine is an app singleton: its one context outlives a test. */
  static instances: FakeAudioContext[] = [];
  state = 'running';
  sampleRate = 48000;
  baseLatency = 0.005;
  outputLatency = 0.02;
  currentTime = 1;
  destination = {};
  constructor() {
    super();
    FakeAudioContext.instances.push(this);
  }
  resume = vi.fn(async () => {
    this.set('running');
  });
  set(state: string) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  suspend = vi.fn(async () => {});
}

const ok = <T,>(value: T) => ({ ok: true as const, value });
let counter = 0;
const getUserMedia = vi.fn();

beforeEach(async () => {
  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  renderer.render.mockImplementation(async () => ok(undefined));
  renderer.noteAtPoint.mockReturnValue(null);
  voices.create.mockImplementation(async () => ok({ playNote: voices.playNote, click: voices.click, stopAll: voices.stopAll, dispose: voices.dispose }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, prefs: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  transport.dropVoices();
  await bootStorage(`transport-ui-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

async function openSong() {
  const view = render(<SongScreen params={{ id: 'starter:trong-com' }} />);
  await waitFor(() => expect(useTransportStore.getState().songStatus).toBe('ready'));
  return view;
}

const toolbar = () => screen.getByRole('toolbar', { name: 'Điều khiển phát nhạc' });
const key = (k: string, init: KeyboardEventInit = {}) => fireEvent.keyDown(window, { key: k, ...init });
/** "Trống cơm" is marked ♩ = 96. */
const BASE_BPM = 96;
/** The played BPM (float noise rounded away). */
const bpmNow = () => Math.round(tempoBpm(BASE_BPM, useTransportStore.getState().tempoPct) * 1e6) / 1e6;
const pctOf = (bpm: number) => (bpm * 100) / BASE_BPM;

describe('Song transport bar (CAP-7)', () => {
  it('one toolbar with play, stop, tempo, metronome and A–B; a single tab stop moved by arrow keys', async () => {
    await openSong();
    const bar = within(toolbar());
    const play = bar.getByRole('button', { name: 'Phát' });
    const stop = bar.getByRole('button', { name: 'Về đầu bài' });
    bar.getByRole('button', { name: 'Chậm hơn 5 BPM' });
    bar.getByRole('button', { name: 'Nhanh hơn 5 BPM' });
    bar.getByRole('button', { name: 'Máy đếm nhịp' });
    bar.getByRole('button', { name: 'Đặt điểm A của đoạn lặp ở ô nhịp đang phát' });
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 96');
    // The reset reads the song's own tempo and is disabled while already there.
    const original = bar.getByRole('button', { name: 'Về nhịp độ gốc ♩ 96' });
    expect(original.textContent).toBe('Gốc ♩ 96');
    expect(original.getAttribute('aria-disabled')).toBe('true');
    expect(toolbar().textContent).not.toMatch(/%/);
    const stops = within(toolbar()).getAllByRole('button').filter((b) => b.tabIndex === 0);
    // Dock order: "Về đầu bài", then play (DESIGN.md → Transport dock).
    expect(stops).toEqual([stop]);
    stop.focus();
    fireEvent.keyDown(stop, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(play);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(stop);
    fireEvent.keyDown(stop, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(within(toolbar()).getAllByRole('button').at(-1));
    // Tooltips carry the shortcut; the accessible name stays the plain label.
    expect(bar.getByRole('button', { name: 'Máy đếm nhịp' }).getAttribute('data-tip')).toBe('Máy đếm nhịp · M');
  });

  it('play starts output-only audio in the gesture (no mic), loads the voices and schedules notes', async () => {
    await openSong();
    const resumes = FakeAudioContext.instances[0]?.resume.mock.calls.length ?? 0;
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    // Created (or resumed) synchronously inside the click: one context for the whole app.
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].resume.mock.calls.length).toBeGreaterThan(resumes);
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    expect(screen.getByRole('button', { name: 'Tạm dừng' })).toBeTruthy();
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(voices.create).toHaveBeenCalledOnce();
    expect(voices.playNote).toHaveBeenCalled(); // the first note is within the lookahead
    fireEvent.click(screen.getByRole('button', { name: 'Tạm dừng' }));
    expect(useTransportStore.getState()).toMatchObject({ playing: false, paused: true });
    expect(voices.stopAll).toHaveBeenCalled();
  });

  it('shortcuts: Space, Esc, [ ], M, L and ← →; skipped while typing or with a modifier', async () => {
    await openSong();
    key(']');
    key(']');
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 105');
    key('[');
    expect(bpmNow()).toBe(100);
    key('m');
    expect(screen.getByRole('button', { name: 'Máy đếm nhịp' }).getAttribute('aria-pressed')).toBe('true');
    key('ArrowRight');
    key('ArrowRight');
    const moved = useTransportStore.getState().currentNoteKey;
    expect(moved).not.toBe('0:0:0');
    key('l');
    expect(useTransportStore.getState().loop).not.toBeNull();
    expect(screen.getByTestId('transport-loop').textContent).toMatch(/^Ô \d+–\d+$/);
    key('L');
    expect(useTransportStore.getState().loop).toBeNull();
    key('Escape');
    expect(useTransportStore.getState().currentNoteKey).toBe('0:0:0');

    key(']', { ctrlKey: true });
    key(']', { shiftKey: true });
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: ']' });
    input.remove();
    expect(bpmNow()).toBe(100);

    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(useTransportStore.getState().preparing || useTransportStore.getState().playing).toBe(true);
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
  });

  it('the − / + buttons step the tempo; the A–B button cycles set A → set B → clear', async () => {
    await openSong();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Chậm hơn 5 BPM' }), { button: 0 });
    fireEvent.pointerUp(screen.getByRole('button', { name: 'Chậm hơn 5 BPM' }));
    expect(bpmNow()).toBe(95); // 96 → the next multiple of 5 below
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 95');
    fireEvent.click(screen.getByRole('button', { name: 'Nhanh hơn 5 BPM' }), { detail: 0 }); // keyboard activation
    expect(bpmNow()).toBe(100);

    const loop = screen.getByTestId('transport-loop');
    fireEvent.click(loop);
    expect(loop.textContent).toMatch(/^A: ô \d+ · đặt B$/);
    key('ArrowRight');
    fireEvent.click(loop);
    expect(useTransportStore.getState().loop).not.toBeNull();
    fireEvent.click(loop);
    expect(useTransportStore.getState().loop).toBeNull();
    expect(loop.textContent).toBe('Đặt điểm A');
  });

  it('"Gốc ♩ 96" resets to the song\'s own tempo and is saved', async () => {
    await openSong();
    for (let i = 0; i < 6; i++) key('[');
    expect(bpmNow()).toBe(70);
    const original = screen.getByRole('button', { name: 'Về nhịp độ gốc ♩ 96' });
    expect(original.hasAttribute('aria-disabled')).toBe(false);
    fireEvent.click(original);
    expect(useTransportStore.getState().tempoPct).toBe(100);
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 96');
    expect(original.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(original); // a no-op at the base
    expect(useTransportStore.getState().tempoPct).toBe(100);
    transport.flushTempo();
    const db = useStorageStore.getState().db!;
    await waitFor(async () => expect(await db.SongPref.get('starter:trong-com')).toEqual({ scoreId: 'starter:trong-com', tempoPct: 100 }));
  });

  it('keyboard reset on "Gốc": focus stays on it and the toolbar keeps exactly one tab stop', async () => {
    await openSong();
    key(']');
    const original = screen.getByRole('button', { name: 'Về nhịp độ gốc ♩ 96' });
    act(() => original.focus());
    expect(document.activeElement).toBe(original);
    fireEvent.click(original, { detail: 0 }); // keyboard activation
    expect(useTransportStore.getState().tempoPct).toBe(100);
    expect(original.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(original);
    const stops = within(toolbar()).getAllByRole('button').filter((b) => b.tabIndex === 0);
    expect(stops).toEqual([original]);
    // Arrow keys move on from it, not back.
    fireEvent.keyDown(original, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Nhanh hơn 5 BPM' }));
  });

  it('− disables at ♩ 25 and + at ♩ 140 (25–150% of ♩ 96, rounded inward to 5 BPM)', async () => {
    await openSong();
    const minus = screen.getByRole('button', { name: 'Chậm hơn 5 BPM' }) as HTMLButtonElement;
    const plus = screen.getByRole('button', { name: 'Nhanh hơn 5 BPM' }) as HTMLButtonElement;
    act(() => transport.setTempo(1));
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 25');
    expect(minus.disabled).toBe(true);
    expect(plus.disabled).toBe(false);
    act(() => transport.setTempo(1000));
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 140');
    expect(plus.disabled).toBe(true);
    expect(minus.disabled).toBe(false);
  });

  it('the tempo is remembered per song: set ♩ 70, leave, reload, reopen → the stepper shows ♩ 70 again', async () => {
    const view = await openSong();
    for (let i = 0; i < 6; i++) key('[');
    expect(bpmNow()).toBe(70);
    view.unmount(); // leaving flushes the pending write
    const db = useStorageStore.getState().db!;
    await waitFor(async () => expect((await db.SongPref.get('starter:trong-com'))?.tempoPct).toBeCloseTo(pctOf(70), 9));

    // Reload: fresh stores hydrated from the same database.
    const name = db.name;
    db.close();
    useLibraryStore.setState({ scores: [], starters: {}, prefs: {}, loaded: false });
    await bootStorage(name);
    await openSong();
    expect(bpmNow()).toBe(70);
    expect(screen.getByTestId('transport-tempo').textContent).toBe('♩ 70');
  });

  it('a pending tempo is saved when the page is hidden (pagehide), without leaving the song', async () => {
    await openSong();
    key('[');
    window.dispatchEvent(new Event('pagehide'));
    const db = useStorageStore.getState().db!;
    await waitFor(async () => expect((await db.SongPref.get('starter:trong-com'))?.tempoPct).toBeCloseTo(pctOf(95), 9));
  });

  it('a failed tempo write records storage.write and leaves the tempo and playback state alone', async () => {
    await openSong();
    clearErrorCodes();
    const db = useStorageStore.getState().db;
    useStorageStore.setState({ db: null });
    key('[');
    transport.flushTempo();
    await waitFor(() => expect(recentErrorCodes()).toContain('storage.write'));
    expect(useTransportStore.getState()).toMatchObject({ songStatus: 'ready', error: null, scoreId: 'starter:trong-com' });
    expect(bpmNow()).toBe(95);
    expect(useLibraryStore.getState().prefs['starter:trong-com']).toBeUndefined();
    useStorageStore.setState({ db });
  });

  it('holding + up to the limit stops repeating once the button disables', async () => {
    await openSong();
    act(() => transport.setTempo(140)); // ♩ 134.4 → ♩ 135, one step below the ♩ 140 limit
    vi.useFakeTimers();
    try {
      const spy = vi.spyOn(transport, 'nudgeTempo');
      const plus = screen.getByRole('button', { name: 'Nhanh hơn 5 BPM' });
      fireEvent.pointerDown(plus, { button: 0 });
      expect(bpmNow()).toBe(140);
      expect((plus as HTMLButtonElement).disabled).toBe(true);
      act(() => vi.advanceTimersByTime(3000));
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Space on a focused button activates that button instead of toggling playback', async () => {
    await openSong();
    const metronome = screen.getByRole('button', { name: 'Máy đếm nhịp' });
    metronome.focus();
    const event = fireEvent.keyDown(metronome, { key: ' ', code: 'Space' });
    expect(event).toBe(true); // not prevented: the browser activates the button
    expect(useTransportStore.getState()).toMatchObject({ playing: false, preparing: false });
  });

  it('tapping a drawn note seeks there; a tap on a rest or blank space is ignored', async () => {
    await openSong();
    const stage = screen.getByTestId('sheet-stage');
    renderer.noteAtPoint.mockReturnValueOnce('1:0:0');
    fireEvent.click(stage, { clientX: 120, clientY: 40 });
    expect(renderer.noteAtPoint).toHaveBeenCalledWith(120, 40);
    expect(useTransportStore.getState().currentNoteKey).toBe('1:0:0');
    fireEvent.click(stage, { clientX: 5, clientY: 5 });
    expect(useTransportStore.getState().currentNoteKey).toBe('1:0:0');
  });

  it('samples that fail to load: the playback.samples card, the transport stays stopped', async () => {
    voices.create.mockImplementation(async () => ({ ok: false, error: { code: 'playback.samples', detail: 'decode' } }));
    await openSong();
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    expect(await screen.findByText('Chưa tải được tiếng sáo')).toBeTruthy();
    expect(useTransportStore.getState().playing).toBe(false);
  });

  it('leaving the screen while playing stops the voices and resets the transport', async () => {
    const view = await openSong();
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    view.unmount();
    expect(voices.stopAll).toHaveBeenCalled();
    expect(useTransportStore.getState()).toMatchObject({ playing: false, scoreId: null });
  });

  it('an audio interruption pauses and shows the resume prompt', async () => {
    await openSong();
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    const ctx = FakeAudioContext.instances[0];
    // The context reports an interruption (iOS call, tab switch).
    act(() => ctx.set('interrupted'));
    expect(useTransportStore.getState()).toMatchObject({ playing: false, paused: true, interrupted: true });
    expect(screen.getByText('Âm thanh vừa bị ngắt nên bài đã tạm dừng.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Phát tiếp' }));
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    expect(screen.queryByTestId('transport-interrupted')).toBeNull();
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('phones: play, tempo and "⋯"; the rest lives in the "⋯" sheet', async () => {
    (window as { matchMedia?: unknown }).matchMedia = (q: string) => ({
      matches: q.includes('767'),
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    await openSong();
    const bar = within(toolbar());
    expect(bar.queryByRole('button', { name: 'Về đầu bài' })).toBeNull();
    fireEvent.click(bar.getByRole('button', { name: 'Thêm điều khiển' }));
    const dialog = screen.getByRole('dialog', { name: 'Điều khiển phát nhạc' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Máy đếm nhịp' }));
    expect(useTransportStore.getState().metronome).toBe(true);
    within(dialog).getByRole('button', { name: 'Về đầu bài' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Đóng' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
