import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { closeData, data } from '../../app/data';
import { bootStorage } from '../../app/storage/boot';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { appError } from '../../core/errors';
import { err } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import type { PitchFrame } from '../../core/pitch';

/** The profiles as stored (through the port). */
async function storedProfiles() {
  const r = await data.repos()!.profiles.list();
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

const h = vi.hoisted(() => {
  const listeners = new Set<(f: unknown) => void>();
  return {
    listeners,
    badChart: false,
    engine: {
      state: 'idle',
      lastError: null,
      config: { a4Hz: 440, gateRms: 0.01, acceptHz: { min: 100, max: 5000 } },
      start: vi.fn(async () => ({ ok: true, value: undefined }) as const),
      resume: vi.fn(async () => ({ ok: true, value: undefined }) as const),
      subscribeState: vi.fn((_fn: (s: string) => void) => () => {}),
      pitch: {
        subscribe: vi.fn((fn: (f: unknown) => void) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        }),
      },
    },
  };
});

vi.mock('../../app/audio-engine', () => ({ engine: h.engine }));
vi.mock('../../app/content/fingering', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../app/content/fingering')>();
  return {
    ...actual,
    loadChart: (...args: Parameters<typeof actual.loadChart>) =>
      h.badChart ? { ok: false, error: { code: 'content.schema', detail: 'bad' } } : actual.loadChart(...args),
  };
});

import { detectBrowser } from '../../app/mic';
import { AppTopBar } from '../../ui';
import { SetupScreen } from './SetupScreen';

let counter = 0;
let rafQueue: FrameRequestCallback[] = [];
let rafTs = 0;
const flushRaf = () => {
  rafTs += 16;
  const q = rafQueue;
  rafQueue = [];
  for (const cb of q) cb(rafTs);
};

beforeEach(async () => {
  h.badChart = false;
  h.engine.config.a4Hz = 440;
  h.engine.state = 'idle';
  h.engine.subscribeState.mockImplementation(() => () => {});
  rafQueue = [];
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {});
  window.history.replaceState(null, '', '#/setup');
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  await bootStorage(`setup-test-${++counter}`);
});

afterEach(() => {
  vi.useRealTimers();
  h.listeners.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  closeData();
  useStorageStore.setState({ issue: null });
});

const HOP = 0.0107;
let clock = 0;
const emit = (f: PitchFrame) => act(() => {
  for (const fn of [...h.listeners]) fn(f);
});
const voiced = (midi: number): PitchFrame => ({ t: (clock += HOP), hz: 1, midi, clarity: 0.97, rms: 0.1 });
const quiet = (rms = 0.001, clarity = 0.2, dt = HOP): PitchFrame => ({ t: (clock += dt), hz: null, midi: null, clarity, rms });
const hold = (midi: number, ms: number) => {
  for (let i = 0; i <= Math.ceil(ms / 1000 / HOP); i++) emit(voiced(midi));
};

/** SetupScreen under the lockup top bar it portals its step progress into, as in the app shell. */
function renderSetup() {
  return render(
    <>
      <AppTopBar variant="lockup" brandName="Gió Trúc" homeHref="#/library" nav={{ label: 'nav', items: [] }} />
      <SetupScreen />
    </>,
  );
}

const step = () => screen.getByTestId('setup').getAttribute('data-step');
const banner = () => screen.getByRole('banner');

/** Welcome (first visit) → "Bắt đầu" → pick a tông → Tiếp. */
async function pickFlute(tong = 'D') {
  renderSetup();
  const start = screen.queryByTestId('welcome-start');
  if (start) fireEvent.click(start);
  fireEvent.click(document.querySelector(`[data-tong="${tong}"]`)!);
  await act(async () => fireEvent.click(screen.getByTestId('setup-next')));
  // Dexie (fake-indexeddb) settles on macrotasks, so wait for the save to finish.
  await waitFor(() => expect(screen.queryByText('Đang lưu…')).toBeNull());
}

async function toTestNote() {
  await pickFlute();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
}

describe('SetupScreen (CAP-1, Flow 0–1)', () => {
  it('a first visit opens on the Welcome: lockup only in the top bar, both CTAs and the decorative preview', () => {
    renderSetup();
    expect(step()).toBe('0');
    expect(screen.getByRole('heading', { level: 1, name: 'Học thổi sáo trúc, có người nghe cùng bạn.' })).toBeTruthy();
    expect(within(banner()).queryByRole('list')).toBeNull(); // no step progress on the Welcome
    expect(screen.queryByTestId('setup-skip')).toBeNull();
    expect(screen.getByTestId('welcome-start').textContent).toBe('Bắt đầu');
    expect(screen.getByTestId('welcome-skip').textContent).toBe('Xem bài nhạc trước');
    expect(screen.getByText('3 bước, khoảng 1 phút')).toBeTruthy();
    const art = document.querySelector('.welcome__preview-art')!;
    expect(art.getAttribute('aria-hidden')).toBe('true');
    expect(within(art as HTMLElement).getByText('Trống cơm')).toBeTruthy();
    expect([...art.querySelectorAll('[data-testid="mini-staff-name"]')].map((n) => n.textContent)).toEqual(['La', 'Si', 'La', 'Fa♯', 'La', 'Rê', 'Si', 'La']);
    expect(art.querySelector('.fingering')?.getAttribute('data-holes')).toBe('closed,closed,open,open,open,open');
    expect(screen.getByText(/^Ví dụ: bản nhạc Trống cơm/).className).toBe('visually-hidden');
  });

  it('Bắt đầu → step 1 with the step progress and "Bỏ qua thiết lập" in the top bar; Rê, Tiếp → profile at A4 440', async () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('welcome-start'));
    expect(step()).toBe('1');
    const progress = within(banner()).getByRole('list', { name: 'Các bước thiết lập' });
    expect(progress.querySelector('[aria-current="step"]')?.textContent).toBe('1Sáo của bạn');
    expect(within(banner()).getByTestId('setup-skip').textContent).toBe('Bỏ qua thiết lập');
    expect(document.body.textContent).not.toMatch(/10 lỗ|sắp có/);
    const tongs = [...screen.getByTestId('tong-choices').querySelectorAll('[role="radio"]')].map((b) => b.querySelector('.tong-tile__name')!.textContent);
    expect(tongs).toEqual(['Đô', 'Rê', 'Mi', 'Fa', 'Sol', 'La', 'Si♭']);
    expect(screen.getByText('Phổ biến').closest('[data-tong]')?.getAttribute('data-tong')).toBe('D');
    expect(screen.getByText('6 lỗ')).toBeTruthy();

    fireEvent.click(document.querySelector('[data-tong="D"]')!);
    await act(async () => fireEvent.click(screen.getByTestId('setup-next')));
    await waitFor(() => expect(step()).toBe('2'));

    const [profile] = useProfileStore.getState().profiles;
    expect(profile).toMatchObject({ name: 'Sáo Rê', tong: 'D', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(profile.id);
    const stored = await storedProfiles();
    expect(stored).toHaveLength(1);
    const done = within(banner()).getByRole('list').querySelector('[data-state="done"]')!;
    expect(done.textContent).toContain('Đã xong');
    expect(within(banner()).getByRole('list').querySelector('[aria-current="step"]')?.textContent).toBe('2Micro');
  });

  it('"Tiếp" stays disabled with its visible reason until a tông is picked', () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('welcome-start'));
    const next = screen.getByTestId('setup-next');
    expect(next.hasAttribute('disabled')).toBe(true);
    const reason = screen.getByText('Chọn tông sáo để tiếp tục.');
    expect(next.getAttribute('aria-describedby')).toBe(reason.id);
    fireEvent.click(document.querySelector('[data-tong="G"]')!);
    expect(screen.getByTestId('setup-next').hasAttribute('disabled')).toBe(false);
    expect(screen.queryByText('Chọn tông sáo để tiếp tục.')).toBeNull();
    expect(screen.getByText('Bạn đổi lại được trong Cài đặt bất cứ lúc nào.')).toBeTruthy();
  });

  it('the tông tiles are a radio group: arrow keys move the choice and focus, one tab stop', () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('welcome-start'));
    const group = screen.getByRole('radiogroup', { name: 'Tông sáo' });
    const radios = within(group).getAllByRole('radio');
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1, -1, -1, -1, -1]);
    fireEvent.keyDown(radios[0], { key: 'ArrowRight' });
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(radios[0], { key: 'ArrowRight' });
    expect(radios[1].getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(radios[1]);
    fireEvent.keyDown(radios[1], { key: 'ArrowLeft' });
    fireEvent.keyDown(radios[0], { key: 'ArrowLeft' });
    expect(radios[6].getAttribute('aria-checked')).toBe('true'); // wraps to Si♭
    expect(radios.map((r) => r.tabIndex)).toEqual([-1, -1, -1, -1, -1, -1, 0]);
    fireEvent.keyDown(radios[6], { key: 'Home' });
    expect(radios[0].getAttribute('aria-checked')).toBe('true');
  });

  it('"Quay lại": step 3 → 2 → 1 → Welcome', async () => {
    await toTestNote();
    expect(step()).toBe('3');
    fireEvent.click(screen.getByTestId('setup-back'));
    expect(step()).toBe('2');
    fireEvent.click(screen.getByTestId('setup-back'));
    expect(step()).toBe('1');
    expect(document.querySelector('[data-tong="D"]')?.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByTestId('setup-back'));
    expect(step()).toBe('0');
  });

  it('"Xem bài nhạc trước" creates and activates Sáo Rê (6 lỗ, A4 440) and opens the Library', async () => {
    renderSetup();
    await act(async () => fireEvent.click(screen.getByTestId('welcome-skip')));
    await waitFor(() => expect(window.location.hash).toBe('#/library'));
    const [profile] = useProfileStore.getState().profiles;
    expect(profile).toMatchObject({ name: 'Sáo Rê', tong: 'D', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(profile.id);
  });

  it('re-running with a flute: starts at step 1 with its tông picked and no "Quay lại"; skip creates nothing', async () => {
    const r = await useProfileStore.getState().create({ name: 'Sáo Sol', tong: 'G', holes: 6 });
    if (!r.ok) throw new Error();
    renderSetup();
    expect(step()).toBe('1');
    expect(screen.queryByTestId('welcome')).toBeNull();
    expect(screen.queryByTestId('setup-back')).toBeNull();
    expect(document.querySelector('[data-tong="G"]')?.getAttribute('aria-checked')).toBe('true');
    await act(async () => fireEvent.click(screen.getByTestId('setup-skip')));
    await waitFor(() => expect(window.location.hash).toBe('#/library'));
    expect(useProfileStore.getState().profiles).toHaveLength(1);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(r.value.id);
  });

  it('"Bỏ qua thiết lập" on a step with no flute yet creates the default Rê first', async () => {
    renderSetup();
    fireEvent.click(screen.getByTestId('welcome-start'));
    await act(async () => fireEvent.click(screen.getByTestId('setup-skip')));
    await waitFor(() => expect(window.location.hash).toBe('#/library'));
    expect(useProfileStore.getState().profiles.map((p) => p.tong)).toEqual(['D']);
  });

  it('a failed create on "Xem bài nhạc trước" shows the error and stays on the Welcome', async () => {
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'quota')));
    renderSetup();
    await act(async () => fireEvent.click(screen.getByTestId('welcome-skip')));
    await waitFor(() => expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write'));
    expect(step()).toBe('0');
    expect(window.location.hash).toBe('#/setup');
    expect(useProfileStore.getState().profiles).toHaveLength(0);
  });

  it('a failed "Bỏ qua thiết lập" on step 1 shows the error and stays', async () => {
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'quota')));
    renderSetup();
    fireEvent.click(screen.getByTestId('welcome-start'));
    await act(async () => fireEvent.click(screen.getByTestId('setup-skip')));
    await waitFor(() => expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write'));
    expect(step()).toBe('1');
    expect(window.location.hash).toBe('#/setup');
  });

  it('with a storage issue active, a failed create still opens the Library', async () => {
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'blocked')));
    useStorageStore.setState({ issue: { code: 'storage.blocked' } });
    renderSetup();
    await act(async () => fireEvent.click(screen.getByTestId('welcome-skip')));
    await waitFor(() => expect(window.location.hash).toBe('#/library'));
  });

  it('nothing is chosen until the profiles are loaded', async () => {
    useProfileStore.setState({ profiles: [], loaded: false });
    renderSetup();
    expect(screen.getByTestId('setup').hasAttribute('data-step')).toBe(false);
    expect(screen.queryByTestId('welcome')).toBeNull();
    act(() => useProfileStore.setState({ loaded: true }));
    expect(step()).toBe('0');
  });

  it('a repo write failure shows the i18n error and stays on step 1', async () => {
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'quota')));
    await pickFlute();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write');
    expect(screen.getByText('Chưa lưu được')).toBeTruthy();
    expect(step()).toBe('1');
  });

  it('a chart that fails the schema shows content.schema and does not crash', async () => {
    h.badChart = true;
    await pickFlute();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('content.schema');
    expect(useProfileStore.getState().profiles).toHaveLength(0);
  });

  it('step 2 explains the mic first; "Để sau, chỉ nghe mẫu" goes to the Library', async () => {
    await pickFlute();
    expect(screen.getByRole('heading', { level: 1, name: 'Cho phép micro để mình nghe bạn thổi.' })).toBeTruthy();
    expect(screen.getByText('Trình duyệt hỏi quyền dùng micro. Bạn chọn «Cho phép».')).toBeTruthy();
    expect(document.querySelector('.setup-perm__box')?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Riêng tư')).toBeTruthy();
    const later = screen.getByTestId('setup-mic-later');
    expect(later.textContent).toBe('Để sau, chỉ nghe mẫu');
    expect(later.getAttribute('href')).toBe('#/library');
  });

  it('step 3 shows "Đang nghe", the meter, the ribbon and a fingering before any note is heard', async () => {
    await toTestNote();
    expect(screen.getByTestId('listening-pill').textContent).toBe('Đang nghe');
    expect(screen.getByTestId('level-meter')).toBeTruthy();
    expect(document.querySelector('.ribbon')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Thế bấm: Bịt kín cả 6 lỗ' })).toBeTruthy(); // the lowest note
    expect(screen.getByText('Chưa có nốt')).toBeTruthy();
    expect(screen.getByText('Rê · nốt thấp nhất của sáo')).toBeTruthy();
    expect(screen.getByTestId('setup-skip-step').getAttribute('href')).toBe('#/library');
  });

  it('the level meter rises with rms and greys out below the noise gate; the ribbon follows the cents', async () => {
    await toTestNote();
    const meter = screen.getByTestId('level-meter');
    const ribbon = document.querySelector('.ribbon')!;
    flushRaf();
    expect(meter.dataset.level).toBe('0');
    expect(meter.dataset.gated).toBe('true');
    emit(quiet(0.005, 0.2));
    flushRaf();
    expect(Number(meter.dataset.level)).toBeGreaterThan(0);
    expect(meter.dataset.gated).toBe('true'); // 0.005 < gateRms 0.01
    const quietLevel = Number(meter.dataset.level);
    emit(voiced(74.1));
    flushRaf();
    expect(Number(meter.dataset.level)).toBeGreaterThan(quietLevel);
    expect(meter.dataset.gated).toBe('false');
    expect(ribbon.getAttribute('data-idle')).toBe('false');
    expect(ribbon.getAttribute('data-zone')).toBe('in');
    emit({ ...voiced(74.4), rms: 1 });
    flushRaf();
    expect(meter.dataset.level).toBe('5');
    expect(ribbon.getAttribute('data-zone')).toBe('far');
  });

  it('starts the engine from the "Bật micro" tap, then a steady Rê ±20c for 300 ms shows ✓ and the fingering', async () => {
    await toTestNote();
    expect(h.engine.start).toHaveBeenCalledOnce();
    expect(step()).toBe('3');

    hold(74.2, 150);
    const listen = screen.getByTestId('setup-listen');
    expect(listen.dataset.signal).toBe('near');
    expect(listen.textContent).toContain('Gần đúng');
    expect(listen.querySelector('[data-kind="near"]')).toBeTruthy();

    hold(74.2, 320);
    const success = screen.getByTestId('setup-success');
    expect(success.textContent).toContain('✓');
    expect(success.textContent).toContain('Gần chuẩn · lệch 20 cent'); // +20c is outside ±10c: offpitch
    expect(screen.queryByTestId('listening-pill')).toBeNull();
    expect(screen.getByText('Đây là nốt Rê. Bạn vừa thổi được nốt đầu tiên.')).toBeTruthy();
    const diagram = screen.getByRole('img', { name: 'Thế bấm: Bịt kín cả 6 lỗ' });
    expect(diagram.getAttribute('data-holes')).toBe('closed,closed,closed,closed,closed,closed');
    expect(screen.getByText('Bảng bấm tạm thời')).toBeTruthy();
    expect(screen.getByTestId('setup-done').getAttribute('href')).toBe('#/library');
    expect(h.listeners.size).toBe(0); // session and meter loop ended on the result

    // A reload finds the saved, active profile, so the first-run redirect no longer fires.
    closeData();
    useProfileStore.setState({ profiles: [], loaded: false });
    useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
    await bootStorage(`setup-test-${counter}`);
    expect(useProfileStore.getState().profiles).toHaveLength(1);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(useProfileStore.getState().profiles[0].id);
  });

  it('only air shows the lip hint; 8 s of silence shows the "can\'t hear" hint', async () => {
    await toTestNote();
    emit(quiet(0.05, 0.4));
    expect(screen.getByTestId('setup-listen').textContent).toBe('Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới.');
    emit(quiet(0.001, 0.2, 4));
    expect(screen.getByTestId('setup-listen').textContent).toBe('');
    emit(quiet(0.001, 0.2, 4.1));
    expect(screen.getByTestId('setup-listen').textContent).toContain('Mình chưa nghe thấy gì');
  });

  it('the live region announces at most once per second', async () => {
    await toTestNote();
    // Fake timers only now: Dexie (fake-indexeddb) needs real ones to save the flute.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      const live = screen.getByTestId('setup-announce');
      expect(live.getAttribute('aria-live')).toBe('polite');
      act(() => vi.advanceTimersByTime(1000));
      emit(quiet(0.05, 0.4));
      expect(live.textContent).toBe('Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới.');
      emit(voiced(60)); // "outside your range", within the same second
      expect(live.textContent).toBe('Mới có tiếng gió — thử che bớt lỗ thổi bằng môi dưới.');
      act(() => vi.advanceTimersByTime(1000));
      expect(live.textContent).toBe('Nốt này nằm ngoài tầm sáo của bạn. Thử một nốt khác nhé.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a steady note within ±10c says "Chuẩn"', async () => {
    await toTestNote();
    hold(74.05, 320);
    expect(screen.getByTestId('setup-success').dataset.evaluation).toBe('correct');
    expect(screen.getByTestId('setup-success').textContent).toContain('Chuẩn · lệch 5 cent');
    expect(screen.getByTestId('setup-success').textContent).not.toContain('Gần chuẩn');
  });

  it('a paused engine shows "Đã tạm dừng" and "Nghe tiếp"; the meter stays visible but resets', async () => {
    let onState: (s: string) => void = () => {};
    h.engine.subscribeState.mockImplementation((fn: (s: string) => void) => {
      onState = fn;
      return () => {};
    });
    await toTestNote();
    const meter = screen.getByTestId('level-meter');
    const ribbon = document.querySelector('.ribbon')!;
    emit(voiced(74.1));
    flushRaf();
    expect(meter.dataset.gated).toBe('false');
    expect(ribbon.getAttribute('data-idle')).toBe('false');
    act(() => {
      h.engine.state = 'needsGesture';
      onState('needsGesture');
    });
    expect(screen.getByTestId('listening-pill').textContent).toBe('Đã tạm dừng');
    expect(screen.getByTestId('level-meter')).toBe(meter);
    expect(meter.dataset.level).toBe('0');
    expect(meter.dataset.gated).toBe('true');
    expect(ribbon.getAttribute('data-idle')).toBe('true');
    expect(ribbon.getAttribute('data-zone')).toBe('');
    expect((document.querySelector('.ribbon__marker') as HTMLElement).style.left).toBe('50%');
    fireEvent.click(screen.getByRole('button', { name: 'Nghe tiếp' }));
    expect(h.engine.resume).toHaveBeenCalled();
  });

  it('a denied mic shows browser steps, "Thử lại" and "Bỏ qua bước này" (→ Library)', async () => {
    h.engine.start.mockResolvedValueOnce({ ok: false, error: { code: 'mic.denied' } } as never);
    await pickFlute();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.denied');
    expect(screen.getByTestId('mic-issue').dataset.code).toBe('mic.denied');
    const help = screen.getByTestId('mic-denied-help');
    expect(within(help).getAllByRole('tab').map((b) => b.textContent)).toEqual(['Chrome hoặc Edge', 'Safari', 'Firefox']);
    expect(within(help).getAllByRole('tab', { selected: true })).toHaveLength(1);
    // The footer carries the one "Thử lại"; the card adds none of its own.
    expect(screen.getAllByRole('button', { name: 'Thử lại' })).toHaveLength(1);
    const skipStep = screen.getByTestId('setup-mic-later');
    expect(skipStep.textContent).toBe('Bỏ qua bước này');
    expect(skipStep.getAttribute('href')).toBe('#/library');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Thử lại' })));
    expect(h.engine.start).toHaveBeenCalledTimes(2);
    expect(step()).toBe('3');
  });

  it('no mic device: the shared mic issue card without browser tabs, and "Thử lại"', async () => {
    h.engine.start.mockResolvedValueOnce({ ok: false, error: { code: 'mic.nodevice' } } as never);
    await pickFlute();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
    expect(screen.getByTestId('mic-issue').dataset.code).toBe('mic.nodevice');
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.nodevice');
    expect(screen.getByRole('heading', { name: 'Chưa tìm thấy micro' })).toBeTruthy();
    expect(screen.queryByTestId('mic-denied-help')).toBeNull();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });

  it('calibration: the lowest note at +20c suggests 445,0 Hz and writes it only on confirm', async () => {
    await toTestNote();
    hold(74, 320);
    fireEvent.click(screen.getByRole('button', { name: 'Hiệu chỉnh A4 (không bắt buộc)' }));
    expect(screen.getByTestId('setup-calibration').textContent).toContain('nốt thấp nhất (Rê)');

    hold(74.2, 2050);
    expect(screen.getByTestId('setup-calibration').dataset.phase).toBe('suggest');
    expect(screen.getByText('Sáo của bạn khớp với A4 = 445,0 Hz. Lưu giá trị này?')).toBeTruthy();
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(440); // nothing written yet

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu A4' })));
    await screen.findByText('Đã lưu A4 = 445,0 Hz.');
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(445);
    const stored = await storedProfiles();
    expect(stored[0].a4Hz).toBe(445);
    expect(screen.getByText('Đã lưu A4 = 445,0 Hz.')).toBeTruthy();
  });

  it('calibration outside 438–445 asks to hold the lowest note and writes nothing', async () => {
    await toTestNote();
    hold(74, 320);
    fireEvent.click(screen.getByRole('button', { name: 'Hiệu chỉnh A4 (không bắt buộc)' }));
    // Another note never resolves; it gets a live "not the lowest note" hint.
    hold(76, 2050);
    expect(screen.getByTestId('setup-calibration').dataset.phase).toBe('listening');
    expect(screen.getByTestId('setup-calibration').textContent).toContain('Đây chưa phải nốt thấp nhất');
    // The lowest note at +45c suggests ~451.5 Hz: outside 438–445.
    hold(74.45, 2050);
    expect(screen.getByTestId('setup-calibration').dataset.phase).toBe('outOfRange');
    expect(screen.getByRole('alert').textContent).toContain('Hãy giữ nốt thấp nhất');
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(440);

    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(screen.getByTestId('setup-calibration').dataset.phase).toBe('listening');
    hold(73.95, 2050);
    expect(screen.getByTestId('setup-calibration').dataset.phase).toBe('suggest');
  });

  it('re-running setup with an existing flute of that tông activates it instead of duplicating', async () => {
    await pickFlute('D');
    const first = useProfileStore.getState().profiles[0];
    await useProfileStore.getState().create({ name: 'Sáo Sol', tong: 'G', holes: 6 });
    document.body.innerHTML = '';
    await pickFlute('D');
    expect(useProfileStore.getState().profiles).toHaveLength(2);
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(first.id);
  });

  it('calibration scales the suggestion from the engine A4 (442: lowest +10c → 444,5 Hz)', async () => {
    h.engine.config.a4Hz = 442;
    await toTestNote();
    hold(74, 320);
    fireEvent.click(screen.getByRole('button', { name: 'Hiệu chỉnh A4 (không bắt buộc)' }));
    hold(74.1, 2050);
    expect(screen.getByText('Sáo của bạn khớp với A4 = 444,5 Hz. Lưu giá trị này?')).toBeTruthy();
  });

  it('a note outside the flute range gets the "outside your range" hint', async () => {
    await toTestNote();
    emit(voiced(60));
    const listen = screen.getByTestId('setup-listen');
    expect(listen.dataset.signal).toBe('far');
    expect(listen.textContent).toBe('Nốt này nằm ngoài tầm sáo của bạn. Thử một nốt khác nhé.');
  });

  it('with two flutes of the same tông, Tiếp keeps the active one', async () => {
    const a = await useProfileStore.getState().create({ name: 'Sáo Rê A', tong: 'D', holes: 6 });
    const b = await useProfileStore.getState().create({ name: 'Sáo Rê B', tong: 'D', holes: 6 });
    if (!a.ok || !b.ok) throw new Error();
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(b.value.id);
    await pickFlute('D');
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(b.value.id);
    expect(useProfileStore.getState().profiles).toHaveLength(2);
  });
});

describe('detectBrowser', () => {
  it.each([
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'chrome'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36 Edg/130.0', 'chrome'],
    ['Mozilla/5.0 (X11; Linux x86_64; rv:132.0) Gecko/20100101 Firefox/132.0', 'firefox'],
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', 'safari'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/130.0 Mobile/15E148 Safari/604.1', 'safari'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 FxiOS/132.0 Mobile/15E148 Safari/605.1.15', 'safari'],
    ['Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1', 'safari'],
  ])('%s → %s', (ua, family) => {
    expect(detectBrowser(ua)).toBe(family);
  });
});
