import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from '../../app/practice';
import { INITIAL_CALIBRATION_STATE, useCalibrationStore } from '../../app/practice/latency-calibration';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, transport, useTransportStore } from '../../app/transport';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { runMetrics } from '../../core/scoring';
import { looksLate } from '../../core/timing';
import { ANNOUNCE_EVERY_MS } from './WaitPanel';

/** The engine is mocked at the app boundary: the mic opens (or is denied) on demand, frames are pushed by hand. */
const h = vi.hoisted(() => {
  const listeners = new Set<(f: unknown) => void>();
  const stateListeners = new Set<(s: string) => void>();
  const ok = { ok: true as const, value: undefined };
  const engine = {
    state: 'idle' as string,
    lastError: null as unknown,
    config: { a4Hz: 440, gateRms: 0.01, acceptHz: { min: 100, max: 5000 } },
    deny: false,
    start: vi.fn(async () => {
      if (engine.deny) {
        setState('error', { code: 'mic.denied' });
        return { ok: false as const, error: { code: 'mic.denied' } };
      }
      setState('running');
      return ok;
    }),
    resume: vi.fn(async () => {
      setState('running');
      return ok;
    }),
    startOutput: vi.fn(async () => ({ ok: true as const, value: {} })),
    holdOutput: vi.fn(() => () => {}),
    timing: () => ({ now: 1, inputLatencyS: 0 }),
    subscribeState: (fn: (s: string) => void) => {
      stateListeners.add(fn);
      return () => void stateListeners.delete(fn);
    },
    pitch: {
      subscribe: vi.fn((fn: (f: unknown) => void) => {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      }),
    },
  };
  function setState(s: string, lastError: unknown = null) {
    engine.state = s;
    engine.lastError = lastError;
    for (const fn of [...stateListeners]) fn(s);
  }
  const renderer = { render: vi.fn(), dispose: vi.fn(), elements: new Map<string, Element>() };
  return { listeners, engine, setState, renderer };
});

vi.mock('../../app/audio-engine', () => ({ engine: h.engine }));
vi.mock('../../adapters/audio/voices', () => ({
  createVoices: async () => ({ ok: true, value: { playNote: vi.fn(), click: vi.fn(), stopAll: vi.fn(), dispose: vi.fn() } }),
}));
vi.mock('../../adapters/score/osmd-renderer', () => ({
  createSheetRenderer: async () => ({
    ok: true,
    value: {
      render: h.renderer.render,
      setZoom: async () => ({ ok: true as const, value: undefined }),
      measureAtPoint: () => null,
      keyAt: () => null,
      elementFor: (key: string) => {
        const short = key.split(':').slice(0, 2).join(':');
        if (!h.renderer.elements.has(short)) h.renderer.elements.set(short, document.createElementNS('http://www.w3.org/2000/svg', 'g'));
        return h.renderer.elements.get(short)!;
      },
      measureElementFor: () => document.createElementNS('http://www.w3.org/2000/svg', 'g'),
      staffSpace: () => 10,
      staffBandFor: () => null,
      headFor: () => null,
      labelsFor: () => [],
      noteAtPoint: () => null,
      drawnNotes: () => [],
      dispose: h.renderer.dispose,
    },
  }),
}));

import { SongScreen } from './SongScreen';

let counter = 0;

beforeEach(async () => {
  h.engine.deny = false;
  h.setState('idle');
  h.renderer.elements.clear();
  h.renderer.render.mockImplementation(async () => ({ ok: true, value: undefined }));
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  useLibraryStore.setState({ scores: [], starters: {}, loaded: false });
  useTransportStore.setState({ ...INITIAL_TRANSPORT_STATE });
  usePracticeStore.setState({ ...INITIAL_PRACTICE_STATE });
  await bootStorage(`tempo-ui-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
  vi.useRealTimers();
});

async function openSong() {
  const view = render(<SongScreen params={{ id: 'starter:trong-com' }} />);
  await waitFor(() => expect(useTransportStore.getState().songStatus).toBe('ready'));
  return view;
}

const toolbar = () => within(screen.getByRole('toolbar', { name: 'Điều khiển phát nhạc' }));
const key = (k: string) => fireEvent.keyDown(window, { key: k });

describe('Song in Theo nhịp (CAP-9)', () => {
  it('Theo nhịp joins the switch; 3 selects it; the metronome and "Tiếng sáo" toggles show; the hint reads as in Theo nhịp', async () => {
    await openSong();
    const tempo = toolbar().getByRole('button', { name: 'Theo nhịp' });
    expect(tempo.getAttribute('aria-pressed')).toBe('false');
    expect(toolbar().queryByTestId('transport-flute')).toBeNull();
    act(() => key('3'));
    expect(useTransportStore.getState().mode).toBe('tempo');
    expect(tempo.getAttribute('aria-pressed')).toBe('true');
    expect(toolbar().getByRole('button', { name: 'Máy đếm nhịp' })).toBeTruthy();
    const flute = toolbar().getByRole('button', { name: 'Tiếng sáo' });
    expect(flute.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(flute);
    expect(useTransportStore.getState().flute).toBe(false);
    expect(flute.getAttribute('aria-pressed')).toBe('false');
    act(() => key('m'));
    expect(useTransportStore.getState().metronome).toBe(true);
    // The mic card shows in Theo nhịp too.
    expect(screen.getByTestId('wait-mic-invite')).toBeTruthy();
    act(() => key('1'));
    expect(toolbar().queryByTestId('transport-flute')).toBeNull();
  });

  it('the first Theo nhịp play shows the headphone hint once; "Chỉ dùng máy đếm nhịp" turns samples off, the metronome on, and plays', async () => {
    await openSong();
    act(() => key('3'));
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Phát' })));
    const hint = screen.getByRole('dialog', { name: 'Đeo tai nghe' });
    expect(within(hint).getByText('Đeo tai nghe để mình nghe rõ tiếng sáo của bạn.')).toBeTruthy();
    expect(h.engine.start).not.toHaveBeenCalled();
    expect(useTransportStore.getState().preparing).toBe(false);
    await act(async () => fireEvent.click(within(hint).getByRole('button', { name: 'Chỉ dùng máy đếm nhịp' })));
    expect(screen.queryByRole('dialog', { name: 'Đeo tai nghe' })).toBeNull();
    expect(useTransportStore.getState()).toMatchObject({ flute: false, metronome: true });
    expect(h.engine.start).toHaveBeenCalled();
    expect(h.engine.startOutput).toHaveBeenCalled();
    await waitFor(() => expect(useSettingsStore.getState().settings.device.headphoneHintSeen).toBe(true));
    const stored = await useStorageStore.getState().db!.Settings.get('settings');
    expect(stored?.device.headphoneHintSeen).toBe(true);
    act(() => transport.stop());
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Phát' })));
    expect(screen.queryByRole('dialog', { name: 'Đeo tai nghe' })).toBeNull();
  });

  it('Results of a Theo nhịp run show the on-time %, without the Chờ caption', async () => {
    await openSong();
    act(() => transport.setMode('tempo'));
    const rows = [0, 1, 2, 3].map((i) => ({
      sessionId: 'r',
      noteKey: `0:${i}:0`,
      measureIndex: 0,
      expectedMidi: 74,
      measuredMidi: 74,
      centsFromTarget: 0,
      state: 'correct' as const,
      onsetMs: [10, -20, 150, 40][i],
    }));
    const metrics = runMetrics(4, rows, 100);
    expect(metrics.pctOnTime).toBe(75);
    act(() =>
      usePracticeStore.setState({
        sheetOpen: true,
        summary: { runId: 'r', mode: 'tempo', metrics, bars: [], abSection: null, verdict: { kind: 'first' }, saveError: null },
      }),
    );
    const dlg = within(screen.getByRole('dialog', { name: 'Kết quả' }));
    expect(dlg.getByTestId('results-ontime').textContent).toBe('75%');
    expect(dlg.queryByText('Chế độ Chờ không chấm nhịp')).toBeNull();
  });

  it('a late Theo nhịp run suggests calibrating; "Hiệu chỉnh" closes Results and opens Settings → Độ trễ (story 17)', async () => {
    useCalibrationStore.setState({ ...INITIAL_CALIBRATION_STATE });
    window.location.hash = '#/song/starter:trong-com';
    await openSong();
    act(() => transport.setMode('tempo'));
    const metrics = runMetrics(0, [], 100);
    const summary = { runId: 'r', mode: 'tempo' as const, metrics, bars: [], abSection: null, verdict: null, saveError: null };
    act(() => usePracticeStore.setState({ sheetOpen: true, summary }));
    expect(screen.queryByTestId('results-latency-hint')).toBeNull();
    act(() => usePracticeStore.setState({ sheetOpen: true, summary: { ...summary, latencyHint: true } }));
    const dlg = within(screen.getByRole('dialog', { name: 'Kết quả' }));
    expect(dlg.getByText('Có vẻ âm thanh bị trễ. Hiệu chỉnh độ trễ?')).toBeTruthy();
    await act(async () => fireEvent.click(dlg.getByRole('button', { name: 'Hiệu chỉnh' })));
    expect(usePracticeStore.getState().sheetOpen).toBe(false);
    expect(screen.queryByRole('dialog', { name: 'Kết quả' })).toBeNull();
    expect(window.location.hash).toBe('#/settings');
    expect(useCalibrationStore.getState().openRequested).toBe(true);
  });

  // The controller is an app singleton: the hint was answered by the test above, so it stays away here.
  it('Space in Theo nhịp goes through the practice controller: the mic opens, then the song plays', async () => {
    await openSong();
    act(() => key('3'));
    h.engine.start.mockClear();
    await act(async () => {
      fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    });
    expect(screen.queryByRole('dialog', { name: 'Đeo tai nghe' })).toBeNull();
    expect(h.engine.start).toHaveBeenCalledOnce();
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
    expect(useTransportStore.getState().flute).toBe(true);
  });

  it('the real latency flag: a late Theo nhịp run writes device.latencyHintSeen; once set, a late run shows no suggestion (story 17)', async () => {
    // The headphone hint is not under test here.
    await useSettingsStore.getState().update({ device: { ...DEFAULT_SETTINGS.device, headphoneHintSeen: true } });
    await openSong();
    act(() => transport.setMode('tempo'));
    const clock = { now: 1 };
    const timing = h.engine.timing;
    h.engine.timing = () => ({ now: clock.now, inputLatencyS: 0, outputLatencyS: 0, baseLatencyS: 0 });
    act(() => transport.setTempo(50)); // ♩ 48 → ♩ 50
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    /** Plays the song 75 ms late (the snapshot's mic offset is 0) until Results open; at ♩ 50 every eighth still holds long enough. */
    const lateRun = () => {
      for (let i = 0; i < 12_000 && !usePracticeStore.getState().sheetOpen; i++) {
        clock.now += 0.01;
        vi.advanceTimersByTime(10);
        const played = clock.now - 0.075;
        const n = transport.soundingNote(played);
        const next = transport.soundingNote(played + 0.03);
        const midi = n && !(next && next !== n && next.midi === n.midi) ? n.midi : null;
        for (const fn of [...h.listeners]) fn({ t: clock.now, hz: midi === null ? null : 1, midi, clarity: midi === null ? 0.1 : 0.97, rms: midi === null ? 0.001 : 0.1 });
      }
    };
    try {
      await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Phát' })));
      act(lateRun);
      expect(usePracticeStore.getState()).toMatchObject({ sheetOpen: true, summary: { mode: 'tempo', latencyHint: true } });
      expect(screen.getByTestId('results-latency-hint')).toBeTruthy();
      vi.useRealTimers();
      await waitFor(() => expect(useSettingsStore.getState().settings.device.latencyHintSeen).toBe(true));
      const stored = await useStorageStore.getState().db!.Settings.get('settings');
      expect(stored?.device.latencyHintSeen).toBe(true);

      // Seen: the same late run again shows no suggestion.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame'] });
      const first = usePracticeStore.getState().summary!.runId;
      await act(async () => fireEvent.click(screen.getByTestId('results-replay')));
      expect(usePracticeStore.getState().sheetOpen).toBe(false);
      act(lateRun);
      expect(usePracticeStore.getState().summary).toMatchObject({ mode: 'tempo' });
      expect(usePracticeStore.getState().summary!.runId).not.toBe(first);
      expect(looksLate(Object.values(usePracticeStore.getState().results).map((r) => r.onsetMs))).toBe(true); // just as late
      expect(usePracticeStore.getState().summary!.latencyHint).toBeUndefined();
      expect(screen.queryByTestId('results-latency-hint')).toBeNull();
    } finally {
      h.engine.timing = timing;
      vi.useRealTimers();
    }
  });

  it('the live region announces the bar while playing in Theo nhịp, and the summary when the run finishes', async () => {
    await openSong();
    act(() => transport.setMode('tempo'));
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    const live = screen.getByTestId('wait-live');
    const keys = usePracticeStore.getState().noteKeys;
    expect(keys).toEqual([]);
    const first = transport.currentNote()!;
    act(() => useTransportStore.setState({ playing: true }));
    expect(live.textContent).toBe(`Ô nhịp ${first.measureLabel}`);
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    const run = usePracticeStore.getState().noteKeys;
    const next = run.find((k) => !k.startsWith(`${first.measureIndex}:`))!;
    act(() => useTransportStore.setState({ currentNoteKey: next }));
    expect(live.textContent).toBe(`Ô nhịp ${transport.currentNote()!.measureLabel}`);
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    act(() => usePracticeStore.setState({ status: 'finished' }));
    expect(live.textContent).toMatch(/^Xong lượt: đúng \d+ trên \d+ nốt\.$/);
  });
});
