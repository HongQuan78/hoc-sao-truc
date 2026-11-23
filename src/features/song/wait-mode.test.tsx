import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_PRACTICE_STATE, usePracticeStore } from '../../app/practice';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { INITIAL_TRANSPORT_STATE, transport, useTransportStore } from '../../app/transport';
import type { PitchFrame } from '../../core/pitch';
import { DEFAULT_SETTINGS } from '../../core/schemas';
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
      keyAt: () => null,
      elementFor: (key: string) => {
        const short = key.split(':').slice(0, 2).join(':');
        if (!h.renderer.elements.has(short)) h.renderer.elements.set(short, document.createElementNS('http://www.w3.org/2000/svg', 'g'));
        return h.renderer.elements.get(short)!;
      },
      measureElementFor: () => document.createElementNS('http://www.w3.org/2000/svg', 'g'),
      noteAtPoint: () => null,
      drawnNotes: () => [],
      dispose: h.renderer.dispose,
    },
  }),
}));

import { SongScreen } from './SongScreen';

const HOP = 512 / 48000;
let clock = 0;
const emit = (f: PitchFrame) => {
  for (const fn of [...h.listeners]) fn(f);
};
/** A breath, then `midi` held for 320 ms. */
const play = (midi: number) =>
  act(() => {
    for (let end = clock + 0.17; clock < end; clock += HOP) emit({ t: clock, hz: null, midi: null, clarity: 0.1, rms: 0.001 });
    for (let end = clock + 0.32; clock < end; clock += HOP) emit({ t: clock, hz: 1, midi, clarity: 0.97, rms: 0.1 });
  });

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
  await bootStorage(`wait-ui-test-${++counter}`);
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

describe('Song in Chờ (CAP-8)', () => {
  it('the Nghe · Chờ switch lives in the toolbar; 1 / 2 select; switching stops; the metronome hides in Chờ', async () => {
    await openSong();
    const nghe = toolbar().getByRole('button', { name: 'Nghe' });
    const cho = toolbar().getByRole('button', { name: 'Chờ' });
    expect(nghe.getAttribute('aria-pressed')).toBe('true');
    expect(toolbar().getByRole('button', { name: 'Máy đếm nhịp' })).toBeTruthy();
    act(() => key('2'));
    expect(useTransportStore.getState().mode).toBe('wait');
    expect(cho.getAttribute('aria-pressed')).toBe('true');
    expect(toolbar().queryByRole('button', { name: 'Máy đếm nhịp' })).toBeNull();
    expect(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })).toBeTruthy();
    act(() => key('m'));
    expect(useTransportStore.getState().metronome).toBe(false);
    act(() => key('1'));
    expect(useTransportStore.getState().mode).toBe('listen');
    fireEvent.click(cho);
    expect(useTransportStore.getState().mode).toBe('wait');
  });

  it('mic not yet allowed: the invite card; "Bật micro" opens it from the tap', async () => {
    await openSong();
    expect(screen.queryByTestId('wait-mic-invite')).toBeNull(); // Nghe needs no mic
    act(() => transport.setMode('wait'));
    expect(screen.getByText('Cho phép micro để mình nghe bạn thổi.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
    expect(h.engine.start).toHaveBeenCalled();
    expect(screen.queryByTestId('wait-mic-invite')).toBeNull();
    expect(useTransportStore.getState().playing).toBe(false); // opening the mic does not start listening
    expect(screen.queryByTestId('wait-hint')).toBeNull(); // the hint is for while listening
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    expect(screen.getByTestId('wait-hint')).toBeTruthy();
  });

  it('mic denied on play: the denied card with browser steps, transport stays stopped, Nghe still plays', async () => {
    h.engine.deny = true;
    await openSong();
    act(() => transport.setMode('wait'));
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    expect(screen.getByTestId('wait-mic-error')).toBeTruthy();
    expect(screen.getByTestId('mic-denied-help')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(useTransportStore.getState().playing).toBe(false);
    act(() => key('1'));
    expect(screen.queryByTestId('wait-mic-error')).toBeNull();
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Phát' })));
    await waitFor(() => expect(useTransportStore.getState().playing).toBe(true));
  });

  it('play listens; held notes colour the sheet and move the cursor; Space pauses', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    expect(useTransportStore.getState().playing).toBe(true);
    const first = transport.currentNote()!;
    play(first.midi + 12); // overblown
    expect(screen.getByTestId('sheet-badges').textContent).toBe('↑8');
    play(first.midi);
    expect(useTransportStore.getState().currentNoteKey).not.toBe(first.noteKey);
    const firstEl = h.renderer.elements.get(first.noteKey.split(':').slice(0, 2).join(':'))!;
    expect(firstEl.classList.contains('sheet-note--octave')).toBe(true);
    const second = transport.currentNote()!;
    play(second.midi + 0.04);
    expect(h.renderer.elements.get(second.noteKey.split(':').slice(0, 2).join(':'))!.classList.contains('sheet-note--correct')).toBe(true);
    act(() => key(' '));
    expect(useTransportStore.getState()).toMatchObject({ playing: false, paused: true });
  });

  it('a mic interruption: the Chờ resume card (not the playback one); "Nghe tiếp" resumes the mic and the same run', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    const runId = usePracticeStore.getState().runId;
    expect(runId).not.toBeNull();
    act(() => h.setState('needsGesture'));
    expect(useTransportStore.getState()).toMatchObject({ playing: false, paused: true, interrupted: true });
    expect(screen.getByTestId('wait-mic-paused')).toBeTruthy();
    expect(screen.queryByTestId('transport-interrupted')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Nghe tiếp' })));
    expect(h.engine.resume).toHaveBeenCalled();
    expect(useTransportStore.getState()).toMatchObject({ playing: true, interrupted: false });
    expect(usePracticeStore.getState().runId).toBe(runId);
    expect(screen.queryByTestId('wait-mic-paused')).toBeNull();
  });

  it('the live region announces wrong and octave attempts with their state word', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    const live = screen.getByTestId('wait-live');
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    const first = transport.currentNote()!;
    play(first.midi + 2);
    expect(live.textContent).toBe('Sai');
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    play(first.midi - 12);
    expect(live.textContent).toBe('Quãng tám');
  });

  it('"Thử chậm hơn?" sits on its bar; tapping it sets tempo −20 and dismisses it (no seek)', async () => {
    await openSong();
    act(() => usePracticeStore.setState({ chips: [{ bar: '0:0', measureIndex: 0, measureLabel: '1' }] }));
    const chip = await screen.findByRole('button', { name: 'Ô nhịp 1 sai nhiều. Thử chậm hơn: giảm nhịp độ 20%' });
    expect(chip.textContent).toBe('Thử chậm hơn?');
    const seek = vi.spyOn(transport, 'seek');
    fireEvent.click(chip);
    expect(useTransportStore.getState().tempoPct).toBe(80);
    expect(seek).not.toHaveBeenCalled();
  });

  it('the live region announces new bars and the run summary, at most once per second', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    const live = screen.getByTestId('wait-live');
    expect(live.getAttribute('aria-live')).toBe('polite');
    expect(live.textContent).toBe(`Ô nhịp ${transport.currentNote()!.measureLabel}`); // the starting bar
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    // Walk to the next bar.
    const bar0 = transport.currentNote()!.measureIndex;
    while (transport.currentNote()!.measureIndex === bar0) play(transport.currentNote()!.midi);
    expect(live.textContent).toBe(`Ô nhịp ${transport.currentNote()!.measureLabel}`);
    act(() => usePracticeStore.setState({ status: 'finished' }));
    expect(live.textContent).toMatch(/^Ô nhịp/); // throttled
    act(() => vi.advanceTimersByTime(ANNOUNCE_EVERY_MS));
    expect(live.textContent).toMatch(/^Xong lượt: đúng \d+ trên \d+ nốt\.$/);
  });
});
