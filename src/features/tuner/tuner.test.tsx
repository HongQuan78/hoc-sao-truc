import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deriveEngineConfig } from '../../app/audio-engine/config-bridge';
import { closeData, data } from '../../app/data';
import { bootStorage } from '../../app/storage/boot';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import type { PitchFrame } from '../../core/pitch';
import { appError } from '../../core/errors';
import { err } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';

/** The profiles as stored (through the port). */
async function storedProfiles() {
  const r = await data.repos()!.profiles.list();
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const h = vi.hoisted(() => {
  const listeners = new Set<(f: unknown) => void>();
  const stateListeners = new Set<(s: string) => void>();
  const engine = {
    state: 'running' as string,
    lastError: null as unknown,
    config: { a4Hz: 440, gateRms: 0.01, acceptHz: { min: 100, max: 5000 } },
    start: vi.fn(async () => ({ ok: true, value: undefined }) as const),
    resume: vi.fn(async () => ({ ok: true, value: undefined }) as const),
    subscribeState: (fn: (s: string) => void) => {
      stateListeners.add(fn);
      return () => {
        stateListeners.delete(fn);
      };
    },
    pitch: {
      subscribe: vi.fn((fn: (f: unknown) => void) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      }),
    },
  };
  const setState = (s: string, lastError: unknown = null) => {
    engine.state = s;
    engine.lastError = lastError;
    for (const fn of [...stateListeners]) fn(s);
  };
  return { listeners, stateListeners, engine, setState };
});

vi.mock('../../app/audio-engine', () => ({ engine: h.engine }));

import { TunerScreen } from './TunerScreen';

const HOP = 0.0107;
let clock = 0;
let rafQueue: FrameRequestCallback[] = [];
let rafTs = 0;

/** Runs one animation frame (16 ms later). */
const flushRaf = () => {
  rafTs += 16;
  const q = rafQueue;
  rafQueue = [];
  for (const cb of q) cb(rafTs);
};

const emit = (f: PitchFrame) =>
  act(() => {
    for (const fn of [...h.listeners]) fn(f);
  });
const voiced = (midi: number, dt = HOP): PitchFrame => ({ t: (clock += dt), hz: 440 * 2 ** ((midi - 69) / 12), midi, clarity: 0.97, rms: 0.1 });
const quiet = (rms = 0.001, clarity = 0.2, dt = HOP): PitchFrame => ({ t: (clock += dt), hz: null, midi: null, clarity, rms });
const hold = (midi: number, frames = 10) => {
  for (let i = 0; i < frames; i++) emit(voiced(midi));
  flushRaf();
};

let counter = 0;

beforeEach(async () => {
  clock = 0;
  rafTs = 0;
  rafQueue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  h.engine.state = 'running';
  h.engine.lastError = null;
  h.engine.config.gateRms = 0.01;
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  await bootStorage(`tuner-test-${++counter}`);
});

afterEach(() => {
  vi.unstubAllGlobals();
  h.listeners.clear();
  h.stateListeners.clear();
  closeData();
});

async function withRe() {
  const r = await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
  if (!r.ok) throw new Error('create failed');
  return r.value;
}

/** Null when nothing is shown: idle never renders the note, octave or chip (no "—"). */
const note = () => screen.queryByTestId('tuner-note')?.textContent ?? null;
const octave = () => screen.queryByTestId('tuner-octave')?.textContent ?? null;
const chip = () => screen.queryByTestId('tuner-chip')?.textContent ?? null;
const hint = () => screen.getByTestId('tuner-hint').textContent;
const ribbon = () => document.querySelector('.ribbon') as HTMLElement;
const marker = () => document.querySelector('.ribbon__marker') as HTMLElement;

describe('TunerScreen (CAP-2) — matrix', () => {
  it('in tune: D5 +4c → "Rê 5", ✓ Chuẩn, green ribbon, Hz and cents', async () => {
    await withRe();
    render(<TunerScreen />);
    expect(note()).toBeNull();
    hold(74.04);
    expect(note()).toBe('Rê');
    expect(octave()).toBe('5');
    expect(chip()).toBe('✓Chuẩn');
    expect(ribbon().dataset.zone).toBe('in');
    expect(ribbon().dataset.idle).toBe('false');
    expect(screen.getByTestId('tuner-cents').textContent).toBe('+4 cent');
    expect(screen.getByTestId('tuner-hz').textContent).toBe('588,7 Hz');
    expect(hint()).toBe('Chuẩn rồi. Giữ hơi đều như thế.');
    expect(screen.getByTestId('tuner-card').dataset.faded).toBe('false');
  });

  it('sharp: +18c → ∿ "Hơi cao +18" and the sharp hint', () => {
    render(<TunerScreen />);
    hold(74.18);
    expect(chip()).toBe('∿Hơi cao ↑+18');
    expect(screen.getByTestId('tuner-chip').querySelector('[data-kind]')!.getAttribute('data-kind')).toBe('near');
    expect(hint()).toBe('Hơi cao một chút. Thổi nhẹ hơn, hoặc xoay sáo ra ngoài.');
    hold(73.85);
    expect(chip()).toBe('∿Hơi thấp ↓−15');
    expect(hint()).toBe('Hơi thấp một chút. Thổi mạnh hơn chút, hoặc xoay sáo vào trong.');
  });

  it('far flat: −40c → ✕ "Thấp −40"; a leaning neighbour clamps the marker at −50', () => {
    render(<TunerScreen />);
    hold(73.6);
    expect(note()).toBe('Rê');
    expect(chip()).toBe('✕Thấp ↓−40');
    expect(ribbon().dataset.zone).toBe('far');
    expect(ribbon().dataset.target).toBe('-40.0');
    // Two frames on Đô♯ (−60c from Rê): not yet stable, so the marker leans on Rê, clamped.
    emit(voiced(73.4));
    emit(voiced(73.4));
    flushRaf();
    expect(note()).toBe('Rê');
    expect(ribbon().dataset.target).toBe('-50.0');
    emit(voiced(73.4));
    flushRaf();
    expect(note()).toBe('Đô♯');
  });

  it('the name changes only after 3 consecutive voiced frames on the new note', () => {
    render(<TunerScreen />);
    hold(74);
    emit(voiced(76));
    emit(voiced(76));
    emit(quiet());
    emit(voiced(76));
    emit(voiced(76));
    expect(note()).toBe('Rê');
    emit(voiced(76));
    expect(note()).toBe('Mi');
  });

  it('note ends: the last note is held 600 ms, then the idle card and the ribbon fades', () => {
    render(<TunerScreen />);
    hold(74);
    for (let i = 0; i < 5; i++) emit(quiet(0.001, 0.2, 0.1)); // 500 ms
    flushRaf();
    expect(note()).toBe('Rê');
    expect(ribbon().dataset.idle).toBe('false');
    emit(quiet(0.001, 0.2, 0.15)); // 650 ms
    flushRaf();
    expect(note()).toBeNull();
    expect(octave()).toBeNull();
    expect(ribbon().dataset.idle).toBe('true');
    expect(screen.getByTestId('tuner-card').dataset.faded).toBe('true');
    expect(screen.queryByTestId('tuner-hz')).toBeNull();
    expect(hint()).toBe('Thổi một nốt — mình đang nghe');
  });

  it('air: rms ≥ 1.5·gate and clarity ≤ 0.7 → the air line replaces the idle h2, no note', () => {
    render(<TunerScreen />);
    emit(quiet(0.015, 0.7));
    expect(hint()).toBe('Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới.');
    expect(screen.getByTestId('tuner-hint').tagName).toBe('H2');
    expect(note()).toBeNull();
  });

  it('silence: 8 s with no voiced or air frame → silence hint', () => {
    render(<TunerScreen />);
    emit(quiet());
    for (let i = 0; i < 15; i++) emit(quiet(0.001, 0.2, 0.5));
    expect(hint()).toBe('Thổi một nốt — mình đang nghe');
    emit(quiet(0.001, 0.2, 0.5));
    expect(hint()).toBe('Mình chưa nghe thấy gì. Thổi mạnh hơn chút, hoặc chỉnh ngưỡng ồn.');
    hold(74);
    expect(hint()).toBe('Chuẩn rồi. Giữ hơi đều như thế.');
  });

  it('A4 stepper +0.5 writes the active profile (440.5) and the engine config follows', async () => {
    const re = await withRe();
    render(<TunerScreen />);
    expect(screen.getByTestId('tuner-a4').textContent).toBe('440,0 Hz');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Tăng A4 0,5 Hz' })));
    await waitFor(() => expect(screen.getByTestId('tuner-a4').textContent).toBe('440,5 Hz'));
    expect(useProfileStore.getState().profiles.find((p) => p.id === re.id)!.a4Hz).toBe(440.5);
    const stored = (await storedProfiles()).find((p) => p.id === re.id);
    expect(stored!.a4Hz).toBe(440.5);
    const config = deriveEngineConfig(useSettingsStore.getState().settings, useProfileStore.getState().profiles);
    expect(config.a4Hz).toBe(440.5);
  });

  it('A4 write failure shows the ErrorNotice', async () => {
    await withRe();
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'quota')));
    render(<TunerScreen />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Giảm A4 0,5 Hz' })));
    await waitFor(() => expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write'));
    expect(screen.getByTestId('tuner-a4').textContent).toBe('440,0 Hz');
  });

  it('no profile: selectors disabled with a link to #/setup; the tuner still runs on defaults', () => {
    render(<TunerScreen />);
    const tongs = screen.getByTestId('tuner-tongs') as HTMLFieldSetElement;
    expect(tongs.disabled).toBe(true);
    expect(screen.getByRole('button', { name: 'Tăng A4 0,5 Hz' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByTestId('tuner-controls').dataset.disabled).toBe('true');
    expect(screen.getByTestId('tuner-a4').textContent).toBe('440,0 Hz');
    expect(within(screen.getByTestId('tuner-no-profile')).getByRole('link').getAttribute('href')).toBe('#/setup');
    hold(69);
    expect(note()).toBe('La');
    expect(octave()).toBe('4');
  });

  it('mic denied: browser steps and "Thử lại", no throw', async () => {
    h.engine.state = 'idle';
    h.engine.start.mockImplementationOnce(async () => {
      h.setState('error', { code: 'mic.denied', detail: 'x' });
      return { ok: false, error: { code: 'mic.denied', detail: 'x' } } as never;
    });
    render(<TunerScreen />);
    expect(screen.getByText('Cho phép micro để mình nghe bạn thổi.')).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
    expect(h.engine.start).toHaveBeenCalledOnce();
    expect(screen.getByTestId('mic-denied-help')).toBeTruthy();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.denied');
    expect(screen.getByRole('heading', { name: 'Chưa được phép dùng micro' })).toBeTruthy();
    expect(screen.getByTestId('listening-pill').textContent).toBe('Micro bị chặn');
    expect(screen.getByTestId('listening-pill').dataset.state).toBe('blocked');
    expect(screen.queryByRole('button', { name: 'Dừng nghe' })).toBeNull();
    // The right column says what still works without a mic.
    const noMic = screen.getByTestId('tuner-no-mic');
    expect(within(noMic).getByRole('link', { name: /Nghe bài mẫu/ }).getAttribute('href')).toBe('#/library');
    expect(within(noMic).getByRole('link', { name: /Học Nhạc lý/ }).getAttribute('href')).toBe('#/theory');
    expect(screen.queryByTestId('tuner-fingering-card')).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Thử lại' })));
    expect(h.engine.start).toHaveBeenCalledTimes(2);
  });

  it('the invite uses the form of address', () => {
    h.engine.state = 'idle';
    useSettingsStore.setState({ settings: { ...DEFAULT_SETTINGS, address: 'bac' } });
    render(<TunerScreen />);
    expect(screen.getByText('Cho phép micro để mình nghe bác thổi.')).toBeTruthy();
  });

  it('interrupted: needsGesture shows a resume button that calls engine.resume()', async () => {
    render(<TunerScreen />);
    act(() => h.setState('needsGesture'));
    await act(async () => fireEvent.click(within(screen.getByTestId('tuner-resume')).getByRole('button')));
    expect(h.engine.resume).toHaveBeenCalledOnce();
  });

  it('leaving "running" with a note shown resets the card; a resume starts fresh', () => {
    render(<TunerScreen />);
    hold(74.18);
    flushRaf();
    expect(note()).toBe('Rê');
    act(() => h.setState('needsGesture'));
    expect(h.listeners.size).toBe(0);
    expect(note()).toBeNull();
    expect(chip()).toBeNull();
    expect(screen.getByTestId('tuner-resume')).toBeTruthy();
    expect(ribbon()).toBeNull();
    expect(screen.getByTestId('listening-pill').dataset.state).toBe('paused');
    act(() => h.setState('running'));
    expect(h.listeners.size).toBe(1);
    expect(note()).toBeNull();
    expect(ribbon().dataset.idle).toBe('true');
    expect(marker().style.left).toBe('50%');
  });

  it('tông change: picking Sol creates and activates "Sáo Sol" at A4 440; Rê is unchanged', async () => {
    const re = await withRe();
    await useProfileStore.getState().stepA4(re.id, 1);
    render(<TunerScreen />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sol' })));
    await waitFor(() => expect(useProfileStore.getState().profiles).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sol' }).hasAttribute('disabled')).toBe(false));
    expect(screen.getByRole('button', { name: 'Sol' }).getAttribute('aria-pressed')).toBe('true');
    const { profiles } = useProfileStore.getState();
    const sol = profiles.find((p) => p.tong === 'G')!;
    expect(sol).toMatchObject({ name: 'Sáo Sol', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(sol.id);
    expect(profiles.find((p) => p.id === re.id)).toMatchObject({ tong: 'D', a4Hz: 441 });
  });

  it('tông change: an existing Sol-6 profile is activated, not duplicated', async () => {
    const sol = await useProfileStore.getState().create({ name: 'Sáo Sol cũ', tong: 'G', holes: 6 }, { activate: false });
    await withRe();
    render(<TunerScreen />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sol' })));
    await waitFor(() => expect(useSettingsStore.getState().settings.activeProfileId).toBe(sol.ok && sol.value.id));
    expect(useProfileStore.getState().profiles).toHaveLength(2);
  });

  it('tông change failure: ErrorNotice and the selection reverts', async () => {
    await withRe();
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'quota')));
    render(<TunerScreen />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Sol' })));
    await waitFor(() => expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write'));
    expect(screen.getByRole('button', { name: 'Rê' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Sol' }).getAttribute('aria-pressed')).toBe('false');
    expect(useProfileStore.getState().profiles).toHaveLength(1);
  });
});

describe('TunerScreen — ribbon marker', () => {
  const leftOf = () => parseFloat(marker().style.left);
  const glide = (n: number) => {
    for (let i = 0; i < n; i++) flushRaf();
  };

  it('glides right of centre when sharp and left when flat', () => {
    render(<TunerScreen />);
    hold(74.2);
    glide(5);
    expect(leftOf()).toBeGreaterThan(50);
    expect(leftOf()).toBeLessThan(70); // +20c ↔ 70%: smoothed, not jumped
    hold(73.8);
    glide(60);
    expect(leftOf()).toBeLessThan(50);
    expect(leftOf()).toBeCloseTo(30, 0);
  });

  it('moves further in one frame under prefers-reduced-motion (k with rate 30, not 11)', () => {
    const firstStep = (reduce: boolean) => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q === '(prefers-reduced-motion: reduce)' }));
      const view = render(<TunerScreen />);
      hold(74.2); // first rAF: dt 0, marker still at the centre
      flushRaf();
      const left = leftOf();
      view.unmount();
      return left;
    };
    const normal = firstStep(false);
    const reduced = firstStep(true);
    expect(normal).toBeGreaterThan(50);
    expect(reduced).toBeGreaterThan(normal);
  });
});

describe('TunerScreen — live region, rendering, keys, fingering', () => {
  it('live region: "{note} {octave}, chuẩn|cao|thấp", at most once per second, only when the text changes', () => {
    render(<TunerScreen />);
    const live = screen.getByTestId('tuner-live');
    expect(live.getAttribute('aria-live')).toBe('polite');
    hold(74);
    expect(live.textContent).toBe('Rê 5, chuẩn');
    hold(74.3, 20); // ~0.2 s later: sharp, but throttled
    expect(live.textContent).toBe('Rê 5, chuẩn');
    hold(74.3, 80); // > 1 s since the last write
    expect(live.textContent).toBe('Rê 5, cao');
    // Not voiced → never written.
    for (let i = 0; i < 20; i++) emit(quiet(0.001, 0.2, 0.1));
    flushRaf();
    expect(live.textContent).toBe('Rê 5, cao');
    expect(ribbon().getAttribute('aria-hidden')).toBe('true');
    expect(document.querySelector('.trail')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('does not re-render per frame: ~90 Hz steady frames cause a bounded number of commits', () => {
    let commits = 0;
    render(
      <Profiler id="tuner" onRender={() => commits++}>
        <TunerScreen />
      </Profiler>,
    );
    const before = commits;
    for (let i = 0; i < 300; i++) {
      emit(voiced(74.02 + (i % 5) * 0.01)); // wobbles inside the green zone
      if (i % 2 === 0) flushRaf();
    }
    expect(commits - before).toBeLessThanOrEqual(3);
    expect(screen.getByTestId('tuner-cents').textContent).toMatch(/cent$/);
  });

  it('Space toggles listening (unsubscribe / subscribe) and is ignored in form controls', () => {
    render(<TunerScreen />);
    expect(h.listeners.size).toBe(1);
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(h.listeners.size).toBe(0);
    expect(screen.getByTestId('tuner-stopped')).toBeTruthy();
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(h.listeners.size).toBe(1);
    const button = screen.getByRole('button', { name: 'Dừng nghe' });
    fireEvent.keyDown(button, { key: ' ', code: 'Space' });
    expect(h.listeners.size).toBe(1);
  });

  it('Space while the mic is off starts it inside the key gesture', () => {
    h.engine.state = 'idle';
    render(<TunerScreen />);
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(h.engine.start).toHaveBeenCalledOnce();
  });

  it('tapping the fingering diagram toggles the fingering name', async () => {
    await withRe();
    render(<TunerScreen />);
    hold(74);
    const toggle = screen.getByTestId('tuner-fingering-toggle');
    expect(screen.queryByTestId('tuner-fingering-name')).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByTestId('tuner-fingering-name').textContent).toBe('Bịt kín cả 6 lỗ');
    fireEvent.click(toggle);
    expect(screen.queryByTestId('tuner-fingering-name')).toBeNull();
  });

  it('a note outside the flute chart names the note and says it is not in the chart', async () => {
    await withRe();
    render(<TunerScreen />);
    hold(40); // E2: far below the Rê flute's range
    const card = screen.getByTestId('tuner-fingering-card');
    expect(within(card).getByTestId('tuner-fingering-none').textContent).toBe('Nốt này không có trong bảng bấm của sáo.');
    expect(within(card).queryByTestId('tuner-fingering-toggle')).toBeNull();
  });
});

describe('TunerScreen — layout states (story 31)', () => {
  /** Elements whose whole text is the placeholder dash. */
  const dashes = () => [...document.querySelectorAll('body *')].filter((el) => el.children.length === 0 && el.textContent?.trim() === '—');

  it('idle: ripple, "Đang nghe" pill with a meter written from frames, idle h2 and sub-line, no "—" glyph', () => {
    render(<TunerScreen />);
    expect(screen.getByTestId('tuner-ripple').dataset.still).toBe('false');
    expect(screen.getByRole('heading', { level: 2, name: 'Thổi một nốt — mình đang nghe' })).toBeTruthy();
    expect(screen.getByText('Giữ hơi đều hai, ba giây. Tên nốt, độ cao thấp và thế bấm sẽ hiện ngay ở đây.')).toBeTruthy();
    expect(screen.getByTestId('tuner-trail-empty').textContent).toBe('Đường cao độ sẽ hiện khi bạn thổi.');
    expect(screen.queryByTestId('tuner-note')).toBeNull();
    expect(dashes()).toEqual([]);

    const pill = screen.getByTestId('listening-pill');
    expect(pill.dataset.state).toBe('live');
    expect(pill.textContent).toBe('Đang nghe');
    expect(screen.getByRole('button', { name: 'Dừng nghe' })).toBeTruthy();
    const meter = within(pill).getByTestId('level-meter');
    expect(meter.dataset.level).toBe('0');
    emit(voiced(74)); // rms 0.1 → −20 dBFS → 3 bars, above the gate
    flushRaf();
    expect(meter.dataset.level).toBe('3');
    expect(meter.dataset.gated).toBe('false');
    emit(quiet(0.005)); // below the 0.01 gate
    flushRaf();
    expect(meter.dataset.gated).toBe('true');
  });

  /** n unvoiced frames at one rms (clarity 0.2; below 1.5 × gate they are not breath noise), then one rAF. */
  const roomFrames = (n: number, rms: number) => {
    for (let i = 0; i < n; i++) emit(quiet(rms, 0.2));
    act(flushRaf); // the room flip is a React state update
  };
  const room = () => screen.getByTestId('tuner-room');

  it('room chip: a burst under 1.5 s stays quiet; ~2 s at or above the gate turns noisy with a link to Settings', () => {
    render(<TunerScreen />);
    expect(room().dataset.room).toBe('quiet');
    expect(room().textContent).toBe('Phòng đang yên — sẵn sàng');
    roomFrames(100, 0.012); // ~1.07 s at the 10.7 ms hop: too short to call the room noisy
    expect(room().dataset.room).toBe('quiet');
    roomFrames(100, 0.012); // now ~2.1 s of noise
    expect(room().dataset.room).toBe('noisy');
    expect(within(room()).getByRole('link', { name: 'thử tăng Ngưỡng ồn' }).getAttribute('href')).toBe('#/settings');
    expect(within(room()).getByTestId('level-meter').dataset.gated).toBe('false');
  });

  it('room chip: hysteresis keeps it noisy between 0.8 × gate and the gate; below that it turns quiet', () => {
    render(<TunerScreen />);
    roomFrames(200, 0.012);
    expect(room().dataset.room).toBe('noisy');
    roomFrames(200, 0.009); // median 0.009: under the 0.01 gate, above 0.008
    expect(room().dataset.room).toBe('noisy');
    roomFrames(200, 0.001);
    expect(room().dataset.room).toBe('quiet');
  });

  it('room chip: a noisy room resets to quiet across stop / resume and an interruption', () => {
    render(<TunerScreen />);
    roomFrames(200, 0.012);
    expect(room().dataset.room).toBe('noisy');
    fireEvent.click(screen.getByRole('button', { name: 'Dừng nghe' }));
    fireEvent.click(within(screen.getByTestId('tuner-stopped')).getByRole('button', { name: 'Nghe tiếp' }));
    expect(room().dataset.room).toBe('quiet');
    roomFrames(200, 0.012);
    expect(room().dataset.room).toBe('noisy');
    act(() => h.setState('needsGesture'));
    act(() => h.setState('running'));
    expect(room().dataset.room).toBe('quiet');
  });

  it('room chip: a shown note hides the chip', () => {
    render(<TunerScreen />);
    hold(74);
    expect(screen.queryByTestId('tuner-room')).toBeNull();
  });

  it('mic not allowed: one invite replaces the card; no pill, ribbon or trail; the right column stays', () => {
    h.engine.state = 'idle';
    render(<TunerScreen />);
    const invite = screen.getByTestId('tuner-mic-invite');
    expect(within(invite).getByTestId('tuner-ripple').dataset.still).toBe('true');
    expect(within(invite).getByText('Âm thanh chỉ được xử lý ngay trên máy của bạn. Không ghi âm, không gửi đi đâu.')).toBeTruthy();
    expect(screen.queryByTestId('tuner-card')).toBeNull();
    expect(document.querySelector('.ribbon')).toBeNull();
    expect(document.querySelector('.trail')).toBeNull();
    expect(screen.queryByTestId('listening-pill')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Dừng nghe' })).toBeNull();
    expect(screen.getByTestId('tuner-fingering-card')).toBeTruthy();
    expect(screen.getByTestId('tuner-controls')).toBeTruthy();
  });

  it('starting: "Đang mở micro…", disabled', () => {
    h.engine.state = 'starting';
    render(<TunerScreen />);
    const start = screen.getByTestId('tuner-mic-start');
    expect(start.textContent).toBe('Đang mở micro…');
    expect(start.hasAttribute('disabled')).toBe(true);
  });

  it('mic denied: the shared card with browser tabs, the detected browser preselected; arrow keys switch tabs', async () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (Windows NT 10.0) Gecko/20100101 Firefox/133.0' });
    h.engine.state = 'error';
    h.engine.lastError = { code: 'mic.denied', detail: 'x' };
    render(<TunerScreen />);
    expect(screen.getByTestId('mic-issue').dataset.code).toBe('mic.denied');
    const help = screen.getByTestId('mic-denied-help');
    const tabs = within(help).getAllByRole('tab');
    expect(tabs.map((b) => b.textContent)).toEqual(['Chrome hoặc Edge', 'Safari', 'Firefox']);
    expect(tabs.map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true']);
    expect(within(help).getByRole('tabpanel').textContent).toContain('micro bị gạch');
    fireEvent.keyDown(tabs[2], { key: 'ArrowRight' });
    expect(help.dataset.browser).toBe('chrome');
    expect(document.activeElement).toBe(tabs[0]);
    expect(within(help).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByTestId('tuner-mic-retry').textContent).toBe('Thử lại');
  });

  it('no device: the same card with the amber tile and "Thử lại", no browser tabs', () => {
    h.engine.state = 'error';
    h.engine.lastError = { code: 'mic.nodevice', detail: 'x' };
    render(<TunerScreen />);
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.nodevice');
    expect(screen.getByTestId('mic-issue').querySelector('.mic-issue__icon')?.getAttribute('data-tone')).toBe('warn');
    expect(screen.getByRole('heading', { name: 'Chưa tìm thấy micro' })).toBeTruthy();
    expect(screen.queryByTestId('mic-denied-help')).toBeNull();
    expect(screen.getByTestId('tuner-mic-retry')).toBeTruthy();
  });

  it('unsupported browser: the amber card with its own title and "Thử lại", no browser tabs', () => {
    h.engine.state = 'error';
    h.engine.lastError = { code: 'mic.unsupported', detail: 'x' };
    render(<TunerScreen />);
    const card = screen.getByTestId('mic-issue');
    expect(card.dataset.code).toBe('mic.unsupported');
    expect(card.querySelector('.mic-issue__icon')?.getAttribute('data-tone')).toBe('warn');
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.unsupported');
    expect(screen.queryByTestId('mic-denied-help')).toBeNull();
    expect(screen.getByTestId('tuner-mic-retry')).toBeTruthy();
  });

  it('mic denied in an unknown browser: the Chrome tab is preselected', () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'SomeUnknownAgent/1.0' });
    h.engine.state = 'error';
    h.engine.lastError = { code: 'mic.denied', detail: 'x' };
    render(<TunerScreen />);
    const help = screen.getByTestId('mic-denied-help');
    expect(help.dataset.browser).toBe('chrome');
    expect(within(help).getAllByRole('tab').map((b) => b.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false']);
  });

  it('stopped: grey "Đã tạm dừng" pill, the stopped line and "Nghe tiếp"', () => {
    render(<TunerScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Dừng nghe' }));
    const pill = screen.getByTestId('listening-pill');
    expect(pill.textContent).toBe('Đã tạm dừng');
    expect(pill.dataset.state).toBe('paused');
    const stopped = screen.getByTestId('tuner-stopped');
    expect(within(stopped).getByText('Đã dừng nghe. Nhấn phím cách hoặc chạm nút để nghe tiếp.')).toBeTruthy();
    fireEvent.click(within(stopped).getByRole('button', { name: 'Nghe tiếp' }));
    expect(h.listeners.size).toBe(1);
    expect(screen.getByTestId('listening-pill').dataset.state).toBe('live');
  });

  it('fingering: a ghost "Chưa có nốt" before a note, then 20px holes numbered 1–6', async () => {
    await withRe();
    render(<TunerScreen />);
    const card = () => screen.getByTestId('tuner-fingering-card');
    await waitFor(() => expect(within(card()).getByText('Chưa có nốt')).toBeTruthy());
    expect(within(card()).getByTestId('tuner-fingering-ghost').getAttribute('aria-hidden')).toBe('true');
    expect(within(card()).getByText('Thổi một nốt để xem thế bấm.')).toBeTruthy();
    hold(74);
    expect(within(card()).queryByTestId('tuner-fingering-ghost')).toBeNull();
    const svg = within(card()).getByRole('img');
    expect(svg.querySelectorAll('.fingering__hole')).toHaveLength(6);
    expect(Number(svg.querySelector('.fingering__hole--closed')!.getAttribute('r'))).toBe(10);
    expect([...svg.querySelectorAll('.fingering__num')].map((n) => n.textContent)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('DOM order: Dừng nghe → fingering toggle → tông tiles', async () => {
    await withRe();
    render(<TunerScreen />);
    hold(74);
    const order = [
      screen.getByRole('button', { name: 'Dừng nghe' }),
      screen.getByTestId('tuner-fingering-toggle'),
      screen.getByRole('button', { name: 'Rê' }),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });
});
