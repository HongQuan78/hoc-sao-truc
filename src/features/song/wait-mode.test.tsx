import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_AUTH_STATE, useAuthStore } from '../../app/auth';
import { createRunSaver, INITIAL_PRACTICE_STATE, usePracticeStore } from '../../app/practice';
import { bootStorage } from '../../app/storage/boot';
import { useLibraryStore } from '../../app/stores/library-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { INITIAL_TRANSPORT_STATE, transport, useTransportStore } from '../../app/transport';
import type { PitchFrame } from '../../core/pitch';
import { DEFAULT_SETTINGS, type AbSection } from '../../core/schemas';
import { DEFAULT_SCORING_CONFIG, runMetrics } from '../../core/scoring';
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
  const renderer = { render: vi.fn(), dispose: vi.fn(), elements: new Map<string, Element>(), labels: new Map<string, Element[]>() };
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
      // Line 1 the name, line 2 the diagram slot (the default labels with a profile).
      labelsFor: (key: string) => {
        const short = key.split(':').slice(0, 2).join(':');
        const text = () => document.createElementNS('http://www.w3.org/2000/svg', 'text');
        if (!h.renderer.labels.has(short)) h.renderer.labels.set(short, [text(), text()]);
        return h.renderer.labels.get(short)!;
      },
      noteAtPoint: () => null,
      drawnNotes: () => [],
      dispose: h.renderer.dispose,
    },
  }),
}));

import { SongScreen } from './SongScreen';
import { closeData, data } from '../../app/data';
import { appError } from '../../core/errors';
import { err } from '../../core/result';

/** Every stored session of the one song these tests play (newest first). */
async function storedSessions() {
  const r = await data.repos()!.practice.listForScore('starter:trong-com');
  return r.ok ? r.value : [];
}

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
  // Runs are saved for a signed-in learner only (story 40).
  useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedIn', user: { id: 'u', email: 'lan@example.com', name: 'Lan' } });
  h.engine.deny = false;
  h.setState('idle');
  h.renderer.elements.clear();
  h.renderer.labels.clear();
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
  useAuthStore.setState(INITIAL_AUTH_STATE);
  closeData();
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
    expect(screen.getByText('Chế độ Chờ cần micro để nghe bạn thổi.')).toBeTruthy();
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
    // Listening without the mic stays available after a denial (story 29; story 34 copy).
    expect(within(screen.getByTestId('wait-mic-error')).getByRole('button', { name: 'Nghe mẫu không cần micro' })).toBeTruthy();
    expect(screen.getByTestId('mic-issue').dataset.code).toBe('mic.denied');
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
    // Shape + glyph + word: the octave pill and its caption.
    expect(screen.getByTestId('sheet-badges').querySelector('.sheet-mark--octave')?.textContent).toBe('↑8');
    expect(screen.getByTestId('sheet-badges').querySelector('.sheet-caption--octave')?.textContent).toBe('Quãng tám');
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

  it('"Thử chậm hơn?" sits on its bar; tapping it sets tempo −20 points (snapped to 5 BPM) and dismisses it (no seek)', async () => {
    await openSong();
    act(() => usePracticeStore.setState({ chips: [{ bar: '0:0', measureIndex: 0, measureLabel: '1' }] }));
    const chip = await screen.findByRole('button', { name: 'Ô nhịp 1 sai nhiều. Thử chậm hơn: giảm nhịp độ' });
    expect(chip.textContent).toBe('Thử chậm hơn?');
    const seek = vi.spyOn(transport, 'seek');
    fireEvent.click(chip);
    expect(useTransportStore.getState().tempoPct).toBeCloseTo((75 * 100) / 96, 9); // 80% of ♩ 96 = ♩ 76.8 → ♩ 75
    expect(seek).not.toHaveBeenCalled();
  });

  it("the current note's inline diagram, and only it, is marked current as the cursor moves", async () => {
    await openSong();
    const layer = await screen.findByTestId('sheet-diagrams');
    await waitFor(() => expect(layer.querySelectorAll('.sheet-diagram').length).toBeGreaterThan(2));
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    const keys = [...layer.querySelectorAll<HTMLElement>('.sheet-diagram')].map((d) => d.dataset.key!);
    for (const k of [keys[1], keys[2]]) {
      act(() => useTransportStore.setState({ currentNoteKey: `${k}:0` }));
      const current = [...layer.querySelectorAll<HTMLElement>('.sheet-diagram[data-current]')];
      expect(current.map((d) => d.dataset.key)).toEqual([k]);
    }
  });

  it('a sheet red-sea chip, once tapped, slows the tempo and stays gone for the run; the bar shows its marks again', async () => {
    await openSong();
    const wrong = (noteKey: string) => ({ sessionId: 's', noteKey, measureIndex: 0, expectedMidi: 74, measuredMidi: 76, centsFromTarget: null, state: 'wrong' as const, onsetMs: 0 });
    act(() => usePracticeStore.setState({ runId: 'r1', noteKeys: ['0:0:0', '0:1:0'], results: { '0:0:0': wrong('0:0:0'), '0:1:0': wrong('0:1:0') } }));
    const chip = await screen.findByRole('button', { name: 'Ô nhịp 1 sai nhiều. Thử chậm hơn: giảm nhịp độ' });
    expect(screen.getByTestId('sheet-badges').querySelectorAll('.sheet-mark')).toHaveLength(0);
    fireEvent.click(chip);
    expect(useTransportStore.getState().tempoPct).toBeCloseTo((75 * 100) / 96, 9); // 80% of ♩ 96 = ♩ 76.8 → ♩ 75
    expect(screen.queryByTestId('sheet-chip')).toBeNull();
    expect(screen.getByTestId('sheet-badges').querySelectorAll('.sheet-mark--wrong')).toHaveLength(2);
    act(() => usePracticeStore.setState({ noteKeys: ['0:0:0', '0:1:0', '0:2:0'], results: { ...usePracticeStore.getState().results, '0:2:0': wrong('0:2:0') } }));
    expect(screen.queryByTestId('sheet-chip')).toBeNull();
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

describe('Results and history (CAP-10)', () => {
  /** Plays every remaining note right (the first one first as `firstMidi`, if given) until listening ends. */
  const finish = (firstMidi?: number) => {
    if (firstMidi !== undefined) play(firstMidi);
    for (let i = 0; i < 500 && useTransportStore.getState().playing; i++) play(transport.currentNote()!.midi);
  };
  const listen = async () => {
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
  };
  const sheet = () => screen.queryByRole('dialog', { name: 'Kết quả' });

  it('a finished run of a guest is not saved: Results say so, with the way to sign up; earlier history stays visible', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    finish(transport.currentNote()!.midi);
    await waitFor(async () => expect(await storedSessions()).toHaveLength(1));

    // The same learner, now a guest, plays the whole song again.
    act(() => useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedOut' }));
    await act(async () => fireEvent.click(within(sheet()!).getByTestId('results-replay')));
    finish();
    const dlg = within(sheet()!);
    expect((await dlg.findByTestId('results-not-saved')).textContent).toBe('Kết quả lần này không được lưu. Đăng ký để lưu bài và lần luyện');
    expect(dlg.queryByTestId('results-saved')).toBeNull();
    expect(dlg.queryByTestId('results-verdict')).toBeNull();
    expect(dlg.queryByTestId('results-best-badge')).toBeNull();
    const history = within(dlg.getByTestId('results-history'));
    await waitFor(() => expect(history.getAllByTestId('history-item')).toHaveLength(1));
    expect(history.queryByTestId('history-current')).toBeNull();
    expect(await storedSessions()).toHaveLength(1);

    fireEvent.click(dlg.getByTestId('results-sign-up'));
    expect(window.location.hash).toBe('#/signup');
    expect(usePracticeStore.getState().sheetOpen).toBe(false);
    window.location.hash = '';
  }, 20_000);

  it('a finished run is saved and opens Results: ring, metrics, bar cards, "Lần đầu", history "Lần này"; the panel history lists it', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    const first = transport.currentNote()!;
    finish(first.midi + 1); // a wrong first attempt on the first note
    expect(sheet()).toBeTruthy();
    const dlg = within(sheet()!);
    const total = usePracticeStore.getState().noteKeys.length;
    const pct = Math.round((100 * (total - 1)) / total);
    expect(dlg.getByTestId('results-pct').textContent).toBe(`${pct}%`);
    expect(dlg.getByRole('img', { name: `Đúng ${pct}% số nốt` })).toBeTruthy();
    expect(dlg.getByTestId('results-ontime').textContent).toBe('—');
    expect(dlg.getByText('Chế độ Chờ không chấm nhịp')).toBeTruthy();
    expect(dlg.getAllByTestId('results-bar')).toHaveLength(1);
    expect(dlg.getByRole('button', { name: `Luyện lại ô nhịp ${first.measureLabel}` })).toBeTruthy();
    const legend = within(dlg.getByRole('list', { name: 'Các nốt trong lượt' }));
    expect(legend.getByText('✓')).toBeTruthy(); // legend glyphs, not colour alone
    expect(legend.getByText('✕')).toBeTruthy();
    expect(await dlg.findByText('Lần đầu — đây là điểm xuất phát của bạn.')).toBeTruthy();
    // Column 1: the summary line names the hardest bar; the stat rows carry captions.
    expect(dlg.getByTestId('results-summary').textContent).toBe(`Đúng ${total - 1}/${total} nốt. Ô nhịp ${first.measureLabel} khó nhất — luyện riêng nhé?`);
    expect(dlg.getByText(`${total - 1} trên ${total} nốt`)).toBeTruthy();
    // Header tags: mode, tempo, scope.
    expect(within(dlg.getByTestId('results-tags')).getByText('Chờ')).toBeTruthy();
    expect(dlg.getByTestId('results-scope').textContent).toMatch(/^Cả bài · ô \S+–\S+$/);
    // Column 2: the bar card has a thumbnail and the wrong note's detail line.
    const card = within(dlg.getByTestId('results-bar'));
    expect(card.getByTestId('results-bar-thumb').querySelector('.mini-staff__note--wrong')).toBeTruthy();
    expect(card.getByText('khó nhất')).toBeTruthy();
    expect(card.getAllByTestId('results-bar-detail')).toHaveLength(1);
    expect(card.getByTestId('results-bar-detail').textContent).toMatch(/^✕thổi \S+ thay \S+$/);
    // Footer: saved, "Chơi lại cả bài" + the primary "Luyện lại ô khó".
    expect(await dlg.findByTestId('results-saved')).toBeTruthy();
    expect(dlg.getByTestId('results-drill-hardest').textContent).toBe(`Luyện lại ô khó · ô ${first.measureLabel}`);
    // Column 3: this song's history, this run marked "Lần này".
    const runHistory = within(dlg.getByTestId('results-history'));
    await waitFor(() => expect(runHistory.getAllByTestId('history-item')).toHaveLength(1));
    expect(runHistory.getByTestId('history-current').textContent).toBe('Lần này');
    expect(runHistory.getByTestId('history-item').getAttribute('data-current')).toBe('true');

    const sessions = await storedSessions();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ scoreId: 'starter:trong-com', mode: 'wait', abSection: null, pctOnTime: null });
    const rows = await data.repos()!.practice.rowsFor(sessions[0].id);
    expect(rows.ok && rows.value).toHaveLength(total);

    const history = screen.getByTestId('practice-history');
    await waitFor(() => expect(within(history).getAllByTestId('history-item')).toHaveLength(1));
    expect(within(history).getByTestId('history-item').textContent).toContain('Cả bài');
    expect(within(history).getByTestId('history-item').textContent).toContain(`đúng ${pct}%`);
    expect(within(history).queryByTestId('history-current')).toBeNull(); // the panel marks nothing
  });

  it('Esc puts focus back on the sheet; Tab stays inside Results', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    finish(transport.currentNote()!.midi + 1);
    const dlg = sheet()!;
    expect(dlg.contains(document.activeElement)).toBe(true);
    const items = Array.from(dlg.querySelectorAll<HTMLElement>('button, a[href]'));
    items[items.length - 1].focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(items[0]);
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    });
    expect(sheet()).toBeNull();
    expect(document.activeElement).toBe(document.getElementById('main'));
    expect(Object.keys(usePracticeStore.getState().results).length).toBeGreaterThan(0);
  });

  it('the primary "Luyện lại ô khó" drills the hardest bar, like its card', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    const first = transport.currentNote()!;
    finish(first.midi + 1);
    await act(async () => fireEvent.click(within(sheet()!).getByTestId('results-drill-hardest')));
    expect(sheet()).toBeNull();
    const s = useTransportStore.getState();
    expect(s).toMatchObject({ mode: 'wait', currentNoteKey: first.noteKey, tempoPct: 100 });
    expect(s.bars[s.loop!.startMeasure].measureIndex).toBe(first.measureIndex);
  });

  it('"Luyện lại ô nhịp": loop on that bar, cursor on its first note, sheet closed, still Chờ', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    const first = transport.currentNote()!;
    finish(first.midi + 1);
    await act(async () => fireEvent.click(within(sheet()!).getByRole('button', { name: `Luyện lại ô nhịp ${first.measureLabel}` })));
    expect(sheet()).toBeNull();
    const s = useTransportStore.getState();
    expect(s).toMatchObject({ mode: 'wait', currentNoteKey: first.noteKey, tempoPct: 100, playing: false });
    expect(s.loop).not.toBeNull();
    expect(s.bars[s.loop!.startMeasure].measureIndex).toBe(first.measureIndex);
  });

  // Two full runs, frame by frame: slow under a parallel full-suite run.
  it('Esc closes Results and keeps the colouring; "Chơi lại cả bài" listens again; a better run is a personal best', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    const first = transport.currentNote()!;
    finish(first.midi + 1);
    await within(sheet()!).findByTestId('results-verdict');
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    });
    expect(sheet()).toBeNull();
    expect(Object.keys(usePracticeStore.getState().results).length).toBeGreaterThan(0);
    act(() => usePracticeStore.setState({ sheetOpen: true }));
    await act(async () => fireEvent.click(within(sheet()!).getByTestId('results-replay')));
    expect(sheet()).toBeNull();
    expect(useTransportStore.getState()).toMatchObject({ playing: true, loop: null, currentNoteKey: first.noteKey });
    finish();
    const dlg = within(sheet()!);
    expect(await dlg.findByText('Tốt nhất từ trước tới giờ')).toBeTruthy();
    expect(dlg.getByTestId('results-ring').getAttribute('data-best')).toBe('true');
    expect(dlg.getByTestId('results-clean').textContent).toBe('Không có ô nhịp nào sai');
    expect(dlg.getByTestId('results-best-badge').textContent).toBe('Tốt nhất');
    // Clean run: "Chơi lại cả bài" is the primary, and the only action.
    expect(dlg.getByTestId('results-replay').className).toContain('button--primary');
    expect(dlg.queryByTestId('results-drill-hardest')).toBeNull();
  }, 20_000);

  it('a failed save still opens Results, with the error notice; nothing is half-written', async () => {
    await openSong();
    const saveRun = vi.spyOn(data.repos()!.practice, 'saveRun').mockResolvedValue(err(appError('storage.write', 'QuotaExceededError')));
    act(() => transport.setMode('wait'));
    await listen();
    finish();
    expect(sheet()).toBeTruthy();
    const notice = await within(sheet()!).findByRole('alert');
    expect(notice.getAttribute('data-code')).toBe('storage.write');
    expect(within(notice).getByText('Chưa lưu được')).toBeTruthy();
    expect(saveRun).toHaveBeenCalled();
    saveRun.mockRestore();
    expect(await storedSessions()).toHaveLength(0);
  });

  it('history labels looped sessions by measureLabel: "Ô a–b", or "Ô a" for one bar; fields read apart', async () => {
    const save = createRunSaver({ canSave: () => true, run: data.run });
    const saveLoop = async (runId: string, abSection: AbSection) => {
      const rows = [{ sessionId: runId, noteKey: '1:0:0', measureIndex: 1, expectedMidi: 74, measuredMidi: 74, centsFromTarget: 2, state: 'correct' as const, onsetMs: null }];
      const snapshot = { mode: 'wait' as const, profile: useProfileStore.getState().profiles[0], scoring: DEFAULT_SCORING_CONFIG, transpose: 0, tempoPct: 100, abSection, offsets: { micOffsetMs: 0, tapOffsetMs: 0 } };
      expect((await save({ runId, scoreId: 'starter:trong-com', notes: [], rows, snapshot, metrics: runMetrics(1, rows) })).saved).toBe(true);
    };
    await saveLoop('loop-a', { fromMeasure: 2, toMeasure: 3 });
    await saveLoop('loop-b', { fromMeasure: 1, toMeasure: 1 });
    await openSong();
    // Labels unlike any index (a MusicXML number can be anything), so a raw index can't pass for one.
    act(() => useTransportStore.setState((st) => ({ bars: st.bars.map((bar) => ({ ...bar, measureLabel: 'm' + bar.measureIndex })) })));
    const history = screen.getByTestId('practice-history');
    await waitFor(() => expect(within(history).getAllByTestId('history-section')).toHaveLength(2));
    const sections = within(history).getAllByTestId('history-section').map((e) => e.textContent);
    expect(sections.sort()).toEqual(['Ô m1', 'Ô m2–m3']);
    expect(within(history).getAllByTestId('history-item')[0].textContent).toMatch(/, Chờ, Ô m/);
  });

  it('a stop mid-run saves nothing and shows no Results; history shows its empty state', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await listen();
    play(transport.currentNote()!.midi);
    act(() => key('Escape'));
    expect(sheet()).toBeNull();
    expect(await storedSessions()).toHaveLength(0);
    expect(await screen.findByTestId('history-empty')).toBeTruthy();
  });
});
