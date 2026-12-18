import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearErrorCodes, recentErrorCodes } from '../../app/error-boundary/diagnostics';
import { INITIAL_CALIBRATION_STATE, latencyCalibration, useCalibrationStore } from '../../app/practice/latency-calibration';
import { buildSnapshot } from '../../app/practice/snapshot';
import { closeData, data } from '../../app/data';
import { bootStorage } from '../../app/storage/boot';
import { useDeviceSettingsStore } from '../../app/stores/device-settings-store';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { appError } from '../../core/errors';
import { err } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { SettingsScreen } from './SettingsScreen';

/** Lesson audio is faked: a hand-moved clock and a click scheduler that only reports its first counted click. */
const la = vi.hoisted(() => {
  const state = { clock: 50, stop: (() => {}) as () => void, release: (() => {}) as () => void };
  return {
    state,
    lessonAudio: {
      startPattern: async () => ({ t0: state.clock + 2.4, stop: () => state.stop() }),
      now: () => state.clock,
      release: () => state.release(),
      playNotes: async () => ({ ok: true, value: undefined }),
    },
  };
});
vi.mock('../../app/theory/lesson-audio', () => ({ lessonAudio: la.lessonAudio }));

let counter = 0;

beforeEach(async () => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  await bootStorage(`settings-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

const originalScrollIntoView = Element.prototype.scrollIntoView;

afterEach(() => {
  Element.prototype.scrollIntoView = originalScrollIntoView;
  closeData();
});

const items = () => screen.getAllByTestId('flute-profile');
const item = (name: string) => items().find((li) => li.textContent?.includes(name))!;
const settle = (fn: () => void) => waitFor(fn);

describe('Settings → "Sáo của bạn" (CAP-13)', () => {
  it('lists the flute; the last one cannot be deleted; links to re-run setup', () => {
    render(<SettingsScreen />);
    expect(screen.getByRole('heading', { name: 'Sáo của bạn' })).toBeTruthy();
    const li = item('Sáo Rê');
    expect(within(li).getByTestId('flute-active').textContent).toBe('Đang dùng');
    expect(within(li).getByText('Tông Rê · 6 lỗ')).toBeTruthy();
    expect(within(li).getByRole('button', { name: 'Xoá' }).hasAttribute('disabled')).toBe(true);
    expect(within(li).getByText('Cần giữ ít nhất một cây sáo.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Chạy lại thiết lập' }).getAttribute('href')).toBe('#/setup');
  });

  it('adds a flute without switching to it, then switches', async () => {
    render(<SettingsScreen />);
    const tongs = screen.getByRole('group', { name: 'Tông của sáo mới' });
    fireEvent.click(within(tongs).getByRole('button', { name: 'Sol' }));
    expect(within(tongs).getByRole('button', { name: 'Sol' }).getAttribute('aria-pressed')).toBe('true');
    await act(async () => fireEvent.click(screen.getByTestId('flute-add')));
    await settle(() => expect(items()).toHaveLength(2));
    const rê = useProfileStore.getState().profiles.find((p) => p.tong === 'D')!;
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(rê.id);

    await act(async () => fireEvent.click(within(item('Sáo Sol')).getByRole('button', { name: 'Dùng sáo này' })));
    await settle(() => expect(within(item('Sáo Sol')).queryByTestId('flute-active')).toBeTruthy());
    const sol = useProfileStore.getState().profiles.find((p) => p.tong === 'G')!;
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(sol.id);
  });

  it('A4 stepper moves in 0.5 Hz steps within 438–445 and persists', async () => {
    render(<SettingsScreen />);
    const li = item('Sáo Rê');
    expect(within(li).getByTestId('flute-a4').textContent).toBe('440,0 Hz');
    await act(async () => fireEvent.click(within(li).getByRole('button', { name: 'Tăng A4 0,5 Hz' })));
    await settle(() => expect(within(item('Sáo Rê')).getByTestId('flute-a4').textContent).toBe('440,5 Hz'));
    const id = useProfileStore.getState().profiles[0].id;
    await useProfileStore.getState().setA4(id, 445);
    await settle(() =>
      expect(within(item('Sáo Rê')).getByRole('button', { name: 'Tăng A4 0,5 Hz' }).hasAttribute('disabled')).toBe(true),
    );
    const listed = await data.repos()!.profiles.list();
    const stored = listed.ok ? listed.value : [];
    expect(stored[0].a4Hz).toBe(445);
  });

  it('renames, refusing an empty name', async () => {
    render(<SettingsScreen />);
    fireEvent.click(within(item('Sáo Rê')).getByRole('button', { name: 'Đổi tên' }));
    const input = screen.getByLabelText('Tên sáo');
    fireEvent.change(input, { target: { value: '  ' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu' })));
    expect(screen.getByText('Hãy đặt tên cho sáo.')).toBeTruthy();
    fireEvent.change(input, { target: { value: 'Sáo của ông' } });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Lưu' })));
    await settle(() => expect(screen.getByText('Sáo của ông')).toBeTruthy());
    expect(useProfileStore.getState().profiles[0].name).toBe('Sáo của ông');
  });

  it('deleting the active flute (after confirming) activates the other', async () => {
    await useProfileStore.getState().create({ name: 'Sáo Sol', tong: 'G', holes: 6 });
    render(<SettingsScreen />);
    const sol = useProfileStore.getState().profiles.find((p) => p.tong === 'G')!;
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(sol.id);

    fireEvent.click(within(item('Sáo Sol')).getByRole('button', { name: 'Xoá' }));
    expect(within(item('Sáo Sol')).getByText(/Xoá «Sáo Sol»\?/)).toBeTruthy();
    await act(async () => fireEvent.click(within(item('Sáo Sol')).getByRole('button', { name: 'Xoá' })));
    await settle(() => expect(items()).toHaveLength(1));
    const rê = useProfileStore.getState().profiles[0];
    expect(rê.tong).toBe('D');
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(rê.id);
  });

  it('a failed add shows ErrorNotice on the section', async () => {
    render(<SettingsScreen />);
    vi.spyOn(data.repos()!.profiles, 'put').mockResolvedValueOnce(err(appError('storage.write', 'closed')));
    await act(async () => fireEvent.click(screen.getByTestId('flute-add')));
    await settle(() => expect(within(screen.getByTestId('flute-profiles')).getByRole('alert').getAttribute('data-code')).toBeTruthy());
    expect(items()).toHaveLength(1);
  });

  it('two quick taps on + move A4 by 1 Hz', async () => {
    render(<SettingsScreen />);
    const up = within(item('Sáo Rê')).getByRole('button', { name: 'Tăng A4 0,5 Hz' });
    await act(async () => {
      fireEvent.click(up);
      fireEvent.click(up);
    });
    await settle(() => expect(within(item('Sáo Rê')).getByTestId('flute-a4').textContent).toBe('441,0 Hz'));
    expect(useProfileStore.getState().profiles[0].a4Hz).toBe(441);
  });
});

const card = (id: string) => screen.getByTestId(id);
const pressed = (el: HTMLElement) => el.getAttribute('aria-pressed') === 'true';
/** The stored Settings and DeviceSettings rows, read through the ports. */
async function storedSettings() {
  const r = await data.repos()!.settings.get();
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}
async function storedDevice() {
  const r = await data.repos()!.device.get();
  if (!r.ok) throw new Error(r.error.code);
  return r.value;
}

describe('Settings → remaining cards (CAP-13)', () => {
  it('no longer shows the "coming soon" blurb', () => {
    render(<SettingsScreen />);
    expect(screen.queryByText(/sẽ có sớm/)).toBeNull();
    for (const id of ['settings-naming', 'settings-appearance', 'settings-language', 'settings-mic']) expect(card(id)).toBeTruthy();
  });

  it('Tên nốt: style, toggles and accidentals write Settings.naming and persist', async () => {
    render(<SettingsScreen />);
    const c = within(card('settings-naming'));
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'C D E' })));
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Số quãng tám' })));
    await act(async () => fireEvent.click(c.getByRole('button', { name: '♭ Giáng' })));
    await settle(() => expect(pressed(c.getByRole('button', { name: '♭ Giáng' }))).toBe(true));
    expect(pressed(c.getByRole('button', { name: 'C D E' }))).toBe(true);
    expect(pressed(c.getByRole('button', { name: 'Số quãng tám' }))).toBe(true);
    const naming = useSettingsStore.getState().settings.naming;
    expect(naming).toMatchObject({ style: 'letter', octaveNumbers: true, accidentals: 'flat' });
    expect((await storedSettings()).naming).toEqual(naming);
    // The flute summary already follows the new naming.
    expect(within(item('Sáo Rê')).getByText('Tông D · 6 lỗ')).toBeTruthy();
  });

  it('quick taps on two naming toggles compose', async () => {
    render(<SettingsScreen />);
    const c = within(card('settings-naming'));
    await act(async () => {
      fireEvent.click(c.getByRole('button', { name: 'Thế bấm' }));
      fireEvent.click(c.getByRole('button', { name: 'Tên thế bấm' }));
    });
    await settle(() => expect(useSettingsStore.getState().settings.naming.fingeringNames).toBe(true));
    expect(useSettingsStore.getState().settings.naming.holeDiagram).toBe(false);
  });

  it('Giao diện: theme and Chữ lớn persist', async () => {
    render(<SettingsScreen />);
    const c = within(card('settings-appearance'));
    expect(pressed(c.getByRole('button', { name: 'Theo máy' }))).toBe(true);
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Đêm' })));
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Chữ lớn' })));
    await settle(() => expect(pressed(c.getByRole('button', { name: 'Chữ lớn' }))).toBe(true));
    expect(pressed(c.getByRole('button', { name: 'Đêm' }))).toBe(true);
    expect(await storedSettings()).toMatchObject({ theme: 'dark', largeText: true });
  });

  it('Xưng hô: picking "bác" renames "Sáo của bác" immediately', async () => {
    render(<SettingsScreen />);
    const group = within(card('settings-language')).getByRole('radiogroup', { name: 'App gọi bạn là' });
    await act(async () => fireEvent.click(within(group).getByRole('radio', { name: 'bác' })));
    await settle(() => expect(screen.getByRole('heading', { name: 'Sáo của bác' })).toBeTruthy());
    expect(within(group).getByRole('radio', { name: 'bác' }).getAttribute('aria-checked')).toBe('true');
    expect((await storedSettings()).address).toBe('bac');
  });

  it('Xưng hô: arrow keys move the choice', async () => {
    render(<SettingsScreen />);
    const bạn = within(card('settings-language')).getByRole('radio', { name: 'bạn' });
    await act(async () => fireEvent.keyDown(bạn, { key: 'ArrowRight' }));
    await settle(() => expect(useSettingsStore.getState().settings.address).toBe('anh'));
  });

  it('English: UI in English and the address group hidden', async () => {
    render(<SettingsScreen />);
    await act(async () => fireEvent.click(within(card('settings-language')).getByRole('button', { name: 'English' })));
    await settle(() => expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy());
    expect(screen.getByRole('heading', { name: 'Your flutes' })).toBeTruthy();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect((await storedSettings()).language).toBe('en');
  });

  it('Ngưỡng ồn: Vừa → Chặt writes 0.02; + is disabled at Rất chặt', async () => {
    render(<SettingsScreen />);
    const c = within(card('settings-mic'));
    expect(c.getByTestId('settings-gate').textContent).toBe('Vừa');
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Chặt hơn' })));
    await settle(() => expect(c.getByTestId('settings-gate').textContent).toBe('Chặt'));
    expect(useSettingsStore.getState().settings.noiseGateRms).toBe(0.02);
    expect((await storedSettings()).noiseGateRms).toBe(0.02);
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Chặt hơn' })));
    await settle(() => expect(c.getByTestId('settings-gate').textContent).toBe('Rất chặt'));
    expect(c.getByRole('button', { name: 'Chặt hơn' }).hasAttribute('disabled')).toBe(true);
    expect(c.getByRole('button', { name: 'Nhạy hơn' }).hasAttribute('disabled')).toBe(false);
  });

  it('two quick taps on − move the gate two levels', async () => {
    render(<SettingsScreen />);
    const c = within(card('settings-mic'));
    await act(async () => {
      fireEvent.click(c.getByRole('button', { name: 'Nhạy hơn' }));
      fireEvent.click(c.getByRole('button', { name: 'Nhạy hơn' }));
    });
    await settle(() => expect(c.getByTestId('settings-gate').textContent).toBe('Rất nhạy'));
    expect(useSettingsStore.getState().settings.noiseGateRms).toBe(0.005);
  });

  it('an odd stored gate (0.03) shows as Chặt', async () => {
    await useSettingsStore.getState().update({ noiseGateRms: 0.03 });
    render(<SettingsScreen />);
    expect(within(card('settings-mic')).getByTestId('settings-gate').textContent).toBe('Chặt');
  });

  it('a failed write shows ErrorNotice and keeps the stored value', async () => {
    clearErrorCodes();
    render(<SettingsScreen />);
    closeData();
    const c = within(card('settings-appearance'));
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Chữ lớn' })));
    await settle(() => expect(c.getByRole('alert').getAttribute('data-code')).toBe('storage.write'));
    expect(pressed(c.getByRole('button', { name: 'Chữ lớn' }))).toBe(false);
    expect(useSettingsStore.getState().settings.largeText).toBe(false);
    expect(recentErrorCodes()).toContain('storage.write');
  });

  it('a failed put (repo error) on the gate also shows ErrorNotice', async () => {
    clearErrorCodes();
    render(<SettingsScreen />);
    // The repository put fails.
    vi.spyOn(data.repos()!.settings, 'put').mockResolvedValueOnce(err(appError('storage.write', 'closed')));
    const c = within(card('settings-mic'));
    await act(async () => fireEvent.click(c.getByRole('button', { name: 'Chặt hơn' })));
    await settle(() => expect(c.getByRole('alert')).toBeTruthy());
    expect(c.getByTestId('settings-gate').textContent).toBe('Vừa');
    expect(useSettingsStore.getState().settings.noiseGateRms).toBe(0.01);
    expect(recentErrorCodes()).toContain('storage.write');
  });

  it('taps on two different cards in the same moment both persist', async () => {
    render(<SettingsScreen />);
    await act(async () => {
      fireEvent.click(within(card('settings-appearance')).getByRole('button', { name: 'Chữ lớn' }));
      fireEvent.click(within(card('settings-mic')).getByRole('button', { name: 'Chặt hơn' }));
      fireEvent.click(within(card('settings-naming')).getByRole('button', { name: 'C D E' }));
    });
    await settle(() => expect(useSettingsStore.getState().settings.naming.style).toBe('letter'));
    expect(useSettingsStore.getState().settings).toMatchObject({ largeText: true, noiseGateRms: 0.02 });
    expect(await storedSettings()).toMatchObject({ largeText: true, noiseGateRms: 0.02, naming: { style: 'letter' } });
  });
});

describe('Settings → Độ trễ (story 17)', () => {
  const lat = () => within(card('settings-latency'));

  beforeEach(() => {
    useCalibrationStore.setState({ ...INITIAL_CALIBRATION_STATE });
    la.state.clock = 50;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  /** Starts a run from the open panel, taps at `lagsMs` after each counted click, then runs the clock past the end. */
  async function tapAlong(lagsMs: readonly number[]) {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Bắt đầu' })));
    const t0 = la.state.clock + 2.4;
    const pad = lat().getByTestId('settings-latency-pad');
    expect(document.activeElement).toBe(pad);
    lagsMs.forEach((lag, k) => {
      la.state.clock = t0 + k * 0.6 + lag / 1000;
      act(() => {
        if (k % 2 === 0) fireEvent.pointerDown(pad);
        else fireEvent.keyDown(pad, { key: ' ', code: 'Space' });
      });
    });
    expect(lat().getByTestId('settings-latency-count').textContent).toBe(`${lagsMs.length}/8`);
    la.state.clock = t0 + 7 * 0.6 + 0.25;
    await act(async () => vi.advanceTimersByTime(10_000));
    vi.useRealTimers();
  }

  it('shows "Tự động" and 0 ms; Đặt lại is disabled at the defaults', () => {
    render(<SettingsScreen />);
    expect(lat().getByRole('heading', { name: 'Độ trễ' })).toBeTruthy();
    expect(lat().getByTestId('settings-latency-mic').textContent).toBe('Tự động');
    expect(lat().getByTestId('settings-latency-tap').textContent).toBe('0 ms');
    expect(lat().getByRole('button', { name: 'Đặt lại' }).hasAttribute('disabled')).toBe(true);
  });

  it('a steady tap-along stores both offsets, shows them, and the next Theo nhịp snapshot uses them', async () => {
    render(<SettingsScreen />);
    fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
    await tapAlong([80, 85, 90, 95, 95, 100, 105, 110]);
    await settle(() => expect(lat().getByTestId('settings-latency-result').textContent).toBe('Đã lưu: micro 95 ms, gõ 95 ms.'));
    expect(lat().getByTestId('settings-latency-mic').textContent).toBe('95 ms');
    expect(lat().getByTestId('settings-latency-tap').textContent).toBe('95 ms');
    expect((await storedDevice())).toMatchObject({ micOffsetMs: 95, tapOffsetMs: 95 });
    const snap = buildSnapshot({
      transport: { mode: 'tempo', scoreId: null, tempoPct: 100, bars: [], loop: null },
      scores: [],
      settings: useSettingsStore.getState().settings,
      device: useDeviceSettingsStore.getState().device,
      profiles: [],
      timing: { outputLatencyS: 0.04, baseLatencyS: 0.01 },
    });
    expect(snap.offsets).toEqual({ micOffsetMs: 95, tapOffsetMs: 95 });
  });

  it('uneven taps ask to try again and write nothing', async () => {
    render(<SettingsScreen />);
    fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
    await tapAlong([20, 30, 40, 50, 60, 70, 80, 85]);
    expect(lat().getByTestId('settings-latency-retry').getAttribute('data-reason')).toBe('uneven');
    expect(lat().getByTestId('settings-latency-retry').textContent).toContain('chưa đều');
    expect(lat().getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect((await storedDevice()).micOffsetMs).toBeNull();
    expect(useDeviceSettingsStore.getState().device).toMatchObject({ micOffsetMs: null, tapOffsetMs: 0 });
  });

  it('too few taps ask to try again', async () => {
    render(<SettingsScreen />);
    fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
    await tapAlong([90, 90, 90, 90, 90]);
    expect(lat().getByTestId('settings-latency-retry').getAttribute('data-reason')).toBe('tooFew');
  });

  it('Huỷ stops the run and writes nothing', async () => {
    const stop = vi.fn();
    la.state.stop = stop;
    render(<SettingsScreen />);
    fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
    await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Bắt đầu' })));
    act(() => fireEvent.click(lat().getByRole('button', { name: 'Huỷ' })));
    expect(stop).toHaveBeenCalled();
    expect(lat().queryByTestId('settings-latency-pad')).toBeNull();
    expect(useCalibrationStore.getState().phase).toEqual({ kind: 'idle' });
    la.state.stop = () => {};
  });

  it('Esc mid-run closes the dialog, stops the clicks and writes nothing', async () => {
    const stop = vi.fn();
    la.state.stop = stop;
    try {
      render(<SettingsScreen />);
      fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Bắt đầu' })));
      const t0 = la.state.clock + 2.4;
      const pad = lat().getByTestId('settings-latency-pad');
      for (let k = 0; k < 7; k++) {
        la.state.clock = t0 + k * 0.6 + 0.09;
        act(() => fireEvent.pointerDown(pad));
      }
      act(() => fireEvent.keyDown(document, { key: 'Escape' }));
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(stop).toHaveBeenCalled();
      expect(useCalibrationStore.getState().phase).toEqual({ kind: 'idle' });
      la.state.clock = t0 + 7 * 0.6 + 1;
      await act(async () => vi.advanceTimersByTime(10_000));
      vi.useRealTimers();
      expect(useDeviceSettingsStore.getState().device).toMatchObject({ micOffsetMs: null, tapOffsetMs: 0 });
      expect((await storedDevice()).micOffsetMs).toBeNull();
    } finally {
      la.state.stop = () => {};
    }
  });

  it('leaving Settings mid-run stops the clicks, releases audio and writes nothing', async () => {
    await useDeviceSettingsStore.getState().update({ micOffsetMs: 107, tapOffsetMs: 95 });
    const stop = vi.fn();
    const release = vi.fn();
    la.state.stop = stop;
    la.state.release = release;
    try {
      const view = render(<SettingsScreen />);
      fireEvent.click(lat().getByRole('button', { name: 'Hiệu chỉnh' }));
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Bắt đầu' })));
      const t0 = la.state.clock + 2.4;
      const pad = lat().getByTestId('settings-latency-pad');
      for (let k = 0; k < 7; k++) {
        la.state.clock = t0 + k * 0.6 + 0.09;
        act(() => fireEvent.pointerDown(pad));
      }
      view.unmount();
      expect(stop).toHaveBeenCalled();
      expect(release).toHaveBeenCalled();
      la.state.clock = t0 + 7 * 0.6 + 1;
      await act(async () => vi.advanceTimersByTime(10_000));
      vi.useRealTimers();
      expect(useCalibrationStore.getState().phase).toEqual({ kind: 'idle' });
      expect(useDeviceSettingsStore.getState().device).toMatchObject({ micOffsetMs: 107, tapOffsetMs: 95 });
      expect((await storedDevice())).toMatchObject({ micOffsetMs: 107, tapOffsetMs: 95 });
    } finally {
      la.state.stop = () => {};
      la.state.release = () => {};
    }
  });

  it('Đặt lại returns to "Tự động" and 0 ms, and persists', async () => {
    await useDeviceSettingsStore.getState().update({ micOffsetMs: 107, tapOffsetMs: 95 });
    render(<SettingsScreen />);
    expect(lat().getByTestId('settings-latency-mic').textContent).toBe('107 ms');
    expect(lat().getByTestId('settings-latency-tap').textContent).toBe('95 ms');
    await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Đặt lại' })));
    await settle(() => expect(lat().getByTestId('settings-latency-mic').textContent).toBe('Tự động'));
    expect(lat().getByTestId('settings-latency-tap').textContent).toBe('0 ms');
    expect(lat().getByRole('button', { name: 'Đặt lại' }).hasAttribute('disabled')).toBe(true);
    expect((await storedDevice())).toMatchObject({ micOffsetMs: null, tapOffsetMs: 0 });
  });

  it('a failed Đặt lại shows the error on the card and keeps the offsets', async () => {
    await useDeviceSettingsStore.getState().update({ micOffsetMs: 107, tapOffsetMs: 95 });
    render(<SettingsScreen />);
    vi.spyOn(data.repos()!.device, 'put').mockResolvedValueOnce(err(appError('storage.write', 'closed')));
    await act(async () => fireEvent.click(lat().getByRole('button', { name: 'Đặt lại' })));
    await settle(() => expect(lat().getByRole('alert')).toBeTruthy());
    expect(lat().getByTestId('settings-latency-mic').textContent).toBe('107 ms');
  });

  it('arriving from Results ("Hiệu chỉnh"): the panel is open and the card scrolled into view', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    latencyCalibration.requestOpen();
    render(<SettingsScreen />);
    expect(lat().getByTestId('settings-latency-panel')).toBeTruthy();
    expect(lat().getByRole('button', { name: 'Bắt đầu' })).toBeTruthy();
    expect(scroll).toHaveBeenCalled();
    expect(useCalibrationStore.getState().openRequested).toBe(false);
  });
});

describe('Settings → layout, index and deep links (story 33)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    window.location.hash = '';
  });

  it('the index lists every section in order; the first is current', () => {
    render(<SettingsScreen />);
    const nav = screen.getByRole('navigation', { name: 'Các mục cài đặt' });
    const items = within(nav).getAllByRole('button');
    expect(items.map((b) => b.textContent)).toEqual([
      'Sáo của bạn',
      'Tên nốt & thế bấm',
      'Giao diện',
      'Xưng hô & ngôn ngữ',
      'Micro & độ trễ',
      'Dữ liệu & giới thiệu',
    ]);
    expect(items[0].getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('heading', { level: 1, name: 'Cài đặt' })).toBeTruthy();
    expect(screen.getByText('Mọi thay đổi được lưu ngay trên máy của bạn.')).toBeTruthy();
    for (const name of ['Tên nốt & thế bấm', 'Giao diện', 'Xưng hô & ngôn ngữ', 'Micro & độ trễ', 'Dữ liệu & giới thiệu']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    }
  });

  it('clicking "Dữ liệu & giới thiệu" scrolls to it, focuses its heading, marks it current and keeps the route', () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    window.location.hash = '#/settings';
    render(<SettingsScreen />);
    const nav = screen.getByRole('navigation', { name: 'Các mục cài đặt' });
    const item = within(nav).getByRole('button', { name: 'Dữ liệu & giới thiệu' });
    fireEvent.click(item);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 2, name: 'Dữ liệu & giới thiệu' }));
    expect(scroll.mock.contexts[0]).toBe(screen.getByTestId('settings-data'));
    expect(item.getAttribute('aria-current')).toBe('true');
    expect(within(nav).getByRole('button', { name: 'Sáo của bạn' }).hasAttribute('aria-current')).toBe(false);
    expect(window.location.hash).toBe('#/settings');
  });

  it('scroll-spy: the last section whose top has passed the top bar is current', () => {
    let fire: () => void = () => {};
    class FakeObserver {
      constructor(cb: () => void) {
        fire = cb;
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    render(<SettingsScreen />);
    const tops: Record<string, number> = {
      'flute-profiles': -900,
      'settings-section-naming': -400,
      'settings-section-appearance': 80,
      'settings-section-language': 500,
      'settings-section-mic': 900,
      'settings-section-data': 1400,
    };
    for (const [id, top] of Object.entries(tops)) {
      document.getElementById(id)!.getBoundingClientRect = () => ({ top }) as DOMRect;
    }
    act(() => fire());
    const nav = screen.getByRole('navigation', { name: 'Các mục cài đặt' });
    expect(within(nav).getByRole('button', { name: 'Giao diện' }).getAttribute('aria-current')).toBe('true');
    expect(within(nav).getByRole('button', { name: 'Sáo của bạn' }).hasAttribute('aria-current')).toBe(false);
  });

  describe('scroll-spy at the end of the page', () => {
    let fire: () => void = () => {};
    const restore: (() => void)[] = [];
    const stub = (obj: object, key: string, value: number) => {
      const had = Object.getOwnPropertyDescriptor(obj, key);
      Object.defineProperty(obj, key, { value, configurable: true });
      restore.push(() => {
        if (had) Object.defineProperty(obj, key, had);
        else delete (obj as Record<string, unknown>)[key];
      });
    };
    beforeEach(() => {
      class FakeObserver {
        constructor(cb: () => void) {
          fire = cb;
        }
        observe() {}
        disconnect() {}
      }
      vi.stubGlobal('IntersectionObserver', FakeObserver);
      Element.prototype.scrollIntoView = vi.fn();
      stub(window, 'scrollY', 2000);
      stub(window, 'innerHeight', 900);
      stub(document.documentElement, 'scrollHeight', 2900);
    });
    afterEach(() => {
      restore.splice(0).forEach((f) => f());
      vi.useRealTimers();
    });

    it('with no pick, the last section is current', () => {
      render(<SettingsScreen />);
      act(() => fire());
      const nav = screen.getByRole('navigation', { name: 'Các mục cài đặt' });
      expect(within(nav).getByRole('button', { name: 'Dữ liệu & giới thiệu' }).getAttribute('aria-current')).toBe('true');
    });

    it('a picked section in view stays current once its scroll settles', async () => {
      render(<SettingsScreen />);
      document.getElementById('settings-section-mic')!.getBoundingClientRect = () => ({ top: 300, bottom: 600 }) as DOMRect;
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const nav = screen.getByRole('navigation', { name: 'Các mục cài đặt' });
      fireEvent.click(within(nav).getByRole('button', { name: 'Micro & độ trễ' }));
      await act(async () => vi.advanceTimersByTime(500));
      act(() => fire());
      expect(within(nav).getByRole('button', { name: 'Micro & độ trễ' }).getAttribute('aria-current')).toBe('true');
      expect(within(nav).getByRole('button', { name: 'Dữ liệu & giới thiệu' }).hasAttribute('aria-current')).toBe(false);
    });
  });

  it('#/settings?section=flute focuses "Sáo của bạn" and drops the query; an unknown key does nothing', () => {
    Element.prototype.scrollIntoView = vi.fn();
    window.location.hash = '#/settings?section=flute';
    const view = render(<SettingsScreen />);
    expect(document.activeElement?.id).toBe('flute-profiles-title');
    expect(window.location.hash).toBe('#/settings');
    view.unmount();

    window.location.hash = '#/settings?section=nope';
    render(<SettingsScreen />);
    expect(document.activeElement?.id).not.toBe('flute-profiles-title');
    expect(window.location.hash).toBe('#/settings?section=nope');
  });

  it('shows the section skeleton while settings load', async () => {
    useSettingsStore.setState({ loaded: false });
    render(<SettingsScreen />);
    expect(await screen.findByTestId('settings-skeleton')).toBeTruthy();
    expect(screen.queryByTestId('flute-profiles')).toBeNull();
  });

  it('"Hiệu chỉnh" opens the "Gõ theo nhịp" dialog; Esc closes it and returns focus', () => {
    useCalibrationStore.setState({ ...INITIAL_CALIBRATION_STATE });
    render(<SettingsScreen />);
    const open = screen.getByRole('button', { name: 'Hiệu chỉnh' });
    open.focus();
    fireEvent.click(open);
    const dialog = screen.getByRole('dialog', { name: 'Gõ theo nhịp' });
    expect(within(dialog).getByTestId('settings-latency-panel').getAttribute('data-phase')).toBe('idle');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(open);
  });
});

describe('Settings → Dữ liệu & giới thiệu (story 33)', () => {
  const data = () => within(card('settings-data'));
  const withStorage = (storage: Partial<StorageManager> | undefined, extra: Record<string, unknown> = {}) =>
    vi.stubGlobal('navigator', { userAgent: 'test-agent', storage, ...extra });

  afterEach(() => vi.unstubAllGlobals());

  it('without navigator.storage: both fallbacks, no request button, nothing throws', async () => {
    withStorage(undefined);
    render(<SettingsScreen />);
    await settle(() => expect(data().getByTestId('settings-storage-used').textContent).toBe('Trình duyệt không cho biết dung lượng'));
    await settle(() => expect(data().getByTestId('settings-persist').getAttribute('data-state')).toBe('unsupported'));
    expect(data().getByText('Trình duyệt này không hỗ trợ')).toBeTruthy();
    expect(data().queryByTestId('settings-persist-request')).toBeNull();
  });

  it('a rejecting estimate reads as unknown', async () => {
    withStorage({ estimate: () => Promise.reject(new Error('no')) });
    render(<SettingsScreen />);
    await settle(() => expect(data().getByTestId('settings-storage-used').getAttribute('data-state')).toBe('unknown'));
  });

  it('storage used: "Đang dùng 2,4 MB" with the usage bar', async () => {
    withStorage({ estimate: async () => ({ usage: 2_400_000, quota: 40_000_000 }), persisted: async () => true, persist: async () => true });
    render(<SettingsScreen />);
    await settle(() => expect(data().getByText('Đang dùng 2,4 MB')).toBeTruthy());
    const bar = data().getByTestId('settings-storage-used').querySelector('.settings-data__bar i') as HTMLElement;
    expect(bar.style.width).toBe('6%');
  });

  it('persistent storage on: the "Đã bật" tag', async () => {
    withStorage({ persisted: async () => true, persist: async () => true });
    render(<SettingsScreen />);
    await settle(() => expect(data().getByTestId('settings-persist').getAttribute('data-state')).toBe('on'));
    expect(data().getByText('Đã bật')).toBeTruthy();
    expect(data().queryByTestId('settings-persist-request')).toBeNull();
  });

  it('persistent storage off: the request turns it on', async () => {
    const persist = vi.fn(async () => true);
    withStorage({ persisted: async () => false, persist });
    render(<SettingsScreen />);
    await settle(() => expect(data().getByTestId('settings-persist').getAttribute('data-state')).toBe('off'));
    expect(data().getByText('Chưa bật')).toBeTruthy();
    await act(async () => fireEvent.click(data().getByRole('button', { name: 'Bật lưu trữ lâu dài' })));
    await settle(() => expect(data().getByTestId('settings-persist').getAttribute('data-state')).toBe('on'));
    expect(persist).toHaveBeenCalledOnce();
  });

  it('a refused request explains that the data is still on this device', async () => {
    withStorage({ persisted: async () => false, persist: async () => false });
    render(<SettingsScreen />);
    await settle(() => expect(data().getByTestId('settings-persist-request')).toBeTruthy());
    await act(async () => fireEvent.click(data().getByTestId('settings-persist-request')));
    await settle(() => expect(data().getByTestId('settings-persist').getAttribute('data-state')).toBe('denied'));
    expect(data().getByText('Trình duyệt chưa cho phép. Dữ liệu vẫn nằm trên máy này.')).toBeTruthy();
  });

  it('a failed copy says so', async () => {
    withStorage(undefined, { clipboard: { writeText: () => Promise.reject(new Error('denied')) } });
    render(<SettingsScreen />);
    await act(async () => fireEvent.click(data().getByTestId('settings-report')));
    await settle(() => expect(data().getByRole('status').textContent).toBe('Không sao chép được. Hãy thử lại.'));
  });

  it('version, privacy note and "Báo lỗi" copies diagnostics without sending anything', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    withStorage(undefined, { clipboard: { writeText } });
    render(<SettingsScreen />);
    expect(data().getByTestId('settings-version').textContent).toBe(`Phiên bản ${__APP_VERSION__}`);
    expect(data().getByRole('heading', { name: 'Gió Trúc' })).toBeTruthy();
    expect(data().getByTestId('settings-privacy').textContent).toBe('Âm thanh micro chỉ được xử lý ngay trên máy, không ghi âm, không tải lên.');
    await act(async () => fireEvent.click(data().getByTestId('settings-report')));
    expect(writeText).toHaveBeenCalledOnce();
    expect(JSON.parse(writeText.mock.calls[0][0])).toMatchObject({ appVersion: __APP_VERSION__ });
    await settle(() => expect(data().getByRole('status').textContent).toBe('Đã sao chép. Thông tin này chỉ nằm trên máy bạn.'));
  });
});
