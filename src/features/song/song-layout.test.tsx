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

const emit = (f: PitchFrame) => {
  for (const fn of [...h.listeners]) fn(f);
};

let counter = 0;

beforeEach(async () => {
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
  await bootStorage(`song-layout-test-${++counter}`);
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
const readout = () => screen.getByTestId('position-readout').textContent;
const callout = () => screen.queryByTestId('panel-callout');
const micRunning = async () => {
  await act(async () => {
    h.setState('running');
  });
};

describe('Song workspace (story 29)', () => {
  it('landmarks: the sheet is main, the panel complementary with three tabs, the dock one toolbar', async () => {
    await openSong();
    expect(screen.getByRole('main').querySelector('.sheet')).toBeTruthy();
    const panel = screen.getByRole('complementary', { name: 'Bảng của bài' });
    const tabs = within(panel).getAllByRole('tab').map((t) => t.textContent);
    expect(tabs).toEqual(['Hiển thị', 'Thông tin', 'Lần luyện']);
    expect(screen.getAllByRole('toolbar')).toHaveLength(1);
    expect(screen.getByTestId('song-tags').textContent).toContain('♩');
  });

  it('position readout: "Ô 1 / N", the loop pass, the note Chờ waits on, and "Đếm vào"', async () => {
    await openSong();
    const bars = useTransportStore.getState().bars;
    const total = bars.reduce((a, b) => (b.measureIndex > a.measureIndex ? b : a)).measureLabel;
    expect(readout()).toBe(`Ô 1 / ${total}`);
    act(() => useTransportStore.setState({ loop: { startMeasure: 0, endMeasure: 1 }, playing: true, loopPass: 2 }));
    expect(readout()).toBe(`Ô 1 / ${total} · lượt lặp 2`);
    act(() => useTransportStore.setState({ loop: null, loopPass: 0, mode: 'wait' }));
    expect(readout()).toBe(`Ô 1 / ${total} · chờ nốt 1`);
    act(() => useTransportStore.setState({ mode: 'listen', countingIn: true, countInBeat: 1, countInBeats: 2, countInBpm: 96 }));
    expect(readout()).toBe('Đếm vào');
  });

  it('count-in pill: "Đếm vào…", one circle per beat, the sounding one marked; gone on the downbeat', async () => {
    await openSong();
    expect(screen.queryByTestId('count-in')).toBeNull();
    act(() => useTransportStore.setState({ countingIn: true, countInBeat: 2, countInBeats: 4, countInBpm: 96 }));
    const pill = screen.getByTestId('count-in');
    expect(within(pill).getByRole('status').textContent).toBe('Đếm vào…');
    expect(pill.textContent).toContain('♩ 96');
    const beats = Array.from(pill.querySelectorAll('.count-in__beat')).map((b) => b.getAttribute('data-state'));
    expect(beats).toEqual(['done', 'now', 'todo', 'todo']);
    act(() => useTransportStore.setState({ countingIn: false }));
    expect(screen.queryByTestId('count-in')).toBeNull();
  });

  it('callout slot priority: mic needed > Đang nghe > Đang lặp > none', async () => {
    await openSong();
    expect(callout()).toBeNull();
    act(() => transport.setLoop({ startMeasure: 0, endMeasure: 1 }));
    expect(callout()?.getAttribute('data-kind')).toBe('loop');
    expect(callout()?.textContent).toContain('Đang lặp ô 1–2');
    act(() => transport.setMode('wait'));
    expect(callout()?.getAttribute('data-kind')).toBe('mic');
    await micRunning();
    // Mic on but not yet listening: the loop callout is back.
    expect(callout()?.getAttribute('data-kind')).toBe('loop');
    act(() => useTransportStore.setState({ playing: true }));
    expect(callout()?.getAttribute('data-kind')).toBe('listening');
    expect(within(callout()!).getByText('Đang nghe')).toBeTruthy();
    // Announced once per live session, not per render.
    expect(screen.getByTestId('listening-live').textContent).toBe('Đang nghe');
    // The dock gains the mic chip, last, only while the mic is live.
    const buttons = toolbar().getAllByRole('button');
    expect(screen.getByTestId('dock-mic').compareDocumentPosition(buttons.at(-1)!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    act(() => transport.setMode('listen'));
    expect(screen.queryByTestId('dock-mic')).toBeNull();
    expect(callout()?.getAttribute('data-kind')).toBe('loop');
  });

  it('mic prompt: "Chỉ nghe mẫu" switches to Nghe', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    const prompt = screen.getByTestId('wait-mic-invite');
    expect(within(prompt).getByText('Chế độ Chờ cần micro để nghe bạn thổi.')).toBeTruthy();
    fireEvent.click(within(prompt).getByRole('button', { name: 'Chỉ nghe mẫu' }));
    expect(useTransportStore.getState().mode).toBe('listen');
    expect(screen.queryByTestId('wait-mic-invite')).toBeNull();
  });

  it('Play in Chờ with no mic asks for the mic from the tap', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    await act(async () => fireEvent.click(toolbar().getByRole('button', { name: 'Bắt đầu nghe' })));
    expect(h.engine.start).toHaveBeenCalled();
  });

  it('level meter: grey (gated) below the noise gate, lit above it, written per animation frame', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    try {
      await openSong();
      act(() => transport.setMode('wait'));
      await micRunning();
      const meter = within(screen.getByTestId('dock-mic')).getByTestId('level-meter');
      const tick = () => {
        const pending = frames.splice(0);
        for (const cb of pending) cb(0);
      };
      act(() => emit({ t: 0, hz: null, midi: null, clarity: 0.1, rms: 0.001 }));
      tick();
      expect(meter.getAttribute('data-gated')).toBe('true');
      act(() => emit({ t: 0.01, hz: 440, midi: 69, clarity: 0.97, rms: 0.1 }));
      tick();
      expect(meter.getAttribute('data-gated')).toBe('false');
      expect(Number(meter.getAttribute('data-level'))).toBeGreaterThan(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('silence hint: after 8 s with nothing above the gate, "Mình chưa nghe thấy gì. Kiểm tra micro nhé."', async () => {
    await openSong();
    act(() => transport.setMode('wait'));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await micRunning();
    act(() => useTransportStore.setState({ playing: true }));
    expect(screen.queryByTestId('silence-hint')).toBeNull();
    act(() => vi.advanceTimersByTime(7000));
    // A frame below the gate does not count as hearing something.
    act(() => emit({ t: 0, hz: null, midi: null, clarity: 0.1, rms: 0.001 }));
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByTestId('silence-hint').textContent).toBe('Mình chưa nghe thấy gì. Kiểm tra micro nhé.');
    act(() => emit({ t: 0.01, hz: 440, midi: 69, clarity: 0.97, rms: 0.1 }));
    expect(screen.queryByTestId('silence-hint')).toBeNull();
  });

  it('panel tabs: Hiển thị by default; Thông tin and Lần luyện switch with a click or the arrow keys', async () => {
    await openSong();
    const tab = (name: string) => screen.getByRole('tab', { name });
    expect(tab('Hiển thị').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('radiogroup', { name: 'Cỡ bản nhạc' })).toBeTruthy();
    fireEvent.click(tab('Thông tin'));
    expect(tab('Thông tin').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('song-info').closest('[role="tabpanel"]')?.hasAttribute('hidden')).toBe(false);
    expect(screen.getByTestId('song-info').textContent).toContain('Bài mẫu có sẵn');
    fireEvent.keyDown(tab('Thông tin'), { key: 'ArrowRight' });
    expect(tab('Lần luyện').getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(tab('Lần luyện'));
    expect(await screen.findByTestId('history-empty')).toBeTruthy();
  });

  it('sheet size S · M · L sets the sheet zoom', async () => {
    await openSong();
    const { useSheetZoomStore } = await import('../../app/sheet');
    fireEvent.click(screen.getByRole('radio', { name: 'L' }));
    expect(useSheetZoomStore.getState().zoom).toBe(1.25);
    fireEvent.click(screen.getByRole('radio', { name: 'S' }));
    expect(useSheetZoomStore.getState().zoom).toBe(0.85);
    fireEvent.click(screen.getByRole('radio', { name: 'M' }));
    expect(useSheetZoomStore.getState().zoom).toBe(1);
  });

  it('drawer at 1024–1279px: "Bảng" opens the panel; Esc closes it and returns focus without stopping playback', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('1279'), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    try {
      await openSong();
      const toggle = screen.getByRole('button', { name: 'Bảng' });
      const panel = screen.getByRole('complementary', { name: 'Bảng của bài' });
      expect(toggle.getAttribute('aria-expanded')).toBe('false');
      expect(toggle.getAttribute('aria-controls')).toBe(panel.id);
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-expanded')).toBe('true');
      expect(panel.hasAttribute('data-open')).toBe(true);
      expect(document.activeElement).toBe(within(panel).getByRole('tab', { name: 'Hiển thị' }));
      const stop = vi.spyOn(transport, 'stop');
      fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
      expect(panel.hasAttribute('data-open')).toBe(false);
      expect(document.activeElement).toBe(toggle);
      expect(stop).not.toHaveBeenCalled();
      stop.mockRestore();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('Song loading (story 29)', () => {
  it('sheet skeleton after 150 ms (not before), with "Đang chuẩn bị bản nhạc…"; never bare loading text', () => {
    vi.useFakeTimers();
    useLibraryStore.setState({ loaded: false });
    render(<SongScreen params={{ id: 'starter:trong-com' }} />);
    expect(screen.queryByTestId('sheet-skeleton')).toBeNull();
    act(() => vi.advanceTimersByTime(100));
    expect(screen.queryByTestId('sheet-skeleton')).toBeNull();
    act(() => vi.advanceTimersByTime(60));
    const skeleton = screen.getByTestId('sheet-skeleton');
    expect(within(skeleton).getByRole('status').textContent).toBe('Đang chuẩn bị bản nhạc…');
    expect(skeleton.querySelectorAll('.sheet-skeleton__system')).toHaveLength(3);
    expect(screen.queryByText('Đang mở bài…')).toBeNull();
  });
});
