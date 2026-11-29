import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bootStorage } from '../../app/storage/boot';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import type { PitchFrame } from '../../core/pitch';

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
import { SetupScreen } from './SetupScreen';

let counter = 0;

beforeEach(async () => {
  h.badChart = false;
  h.engine.config.a4Hz = 440;
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  await bootStorage(`setup-test-${++counter}`);
});

afterEach(() => {
  h.listeners.clear();
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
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

async function pickFlute(tong = 'D') {
  render(<SetupScreen />);
  fireEvent.click(document.querySelector(`[data-tong="${tong}"]`)!);
  await act(async () => fireEvent.click(screen.getByTestId('setup-next')));
  // Dexie (fake-indexeddb) settles on macrotasks, so wait for the save to finish.
  await waitFor(() => expect(screen.queryByText('Đang lưu…')).toBeNull());
}

async function toTestNote() {
  await pickFlute();
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
}

describe('SetupScreen (CAP-1, Flow 1)', () => {
  it('Rê, 6 holes, Tiếp → profile created and active at A4 440; "Bỏ qua" appears from step 2', async () => {
    render(<SetupScreen />);
    expect(screen.getByText('Bước 1/3')).toBeTruthy();
    expect(screen.queryByTestId('setup-skip')).toBeNull();
    expect(screen.getByRole('button', { name: /10 lỗ/ }).hasAttribute('disabled')).toBe(true);
    const tongs = [...screen.getByTestId('tong-choices').querySelectorAll('button')].map((b) => b.textContent);
    expect(tongs).toEqual(['Đô', 'Rê', 'Mi', 'Fa', 'Sol', 'La', 'Si♭']);

    fireEvent.click(screen.getByRole('button', { name: 'Rê' }));
    await act(async () => fireEvent.click(screen.getByTestId('setup-next')));
    await screen.findByText('Bước 2/3');

    const [profile] = useProfileStore.getState().profiles;
    expect(profile).toMatchObject({ name: 'Sáo Rê', tong: 'D', holes: 6, a4Hz: 440 });
    expect(useSettingsStore.getState().settings.activeProfileId).toBe(profile.id);
    const stored = await useStorageStore.getState().db!.InstrumentProfile.toArray();
    expect(stored).toHaveLength(1);
    expect(screen.getByText('Bước 2/3')).toBeTruthy();
    expect(screen.getByTestId('setup-skip').getAttribute('href')).toBe('#/library');
  });

  it('a repo write failure shows the i18n error and stays on step 1', async () => {
    vi.spyOn(useStorageStore.getState().db!.InstrumentProfile, 'put').mockRejectedValueOnce(new Error('quota'));
    await pickFlute();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('storage.write');
    expect(screen.getByText('Chưa lưu được')).toBeTruthy();
    expect(screen.getByText('Bước 1/3')).toBeTruthy();
  });

  it('a chart that fails the schema shows content.schema and does not crash', async () => {
    h.badChart = true;
    await pickFlute();
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('content.schema');
    expect(useProfileStore.getState().profiles).toHaveLength(0);
  });

  it('starts the engine from the "Bật micro" tap, then a steady Rê ±20c for 300 ms shows ✓ and the fingering', async () => {
    await toTestNote();
    expect(h.engine.start).toHaveBeenCalledOnce();
    expect(screen.getByText('Bước 3/3')).toBeTruthy();

    hold(74.2, 150);
    const listen = screen.getByTestId('setup-listen');
    expect(listen.dataset.signal).toBe('near');
    expect(listen.textContent).toContain('Gần đúng');
    expect(listen.querySelector('[data-kind="near"]')).toBeTruthy();

    hold(74.2, 320);
    const success = screen.getByTestId('setup-success');
    expect(success.textContent).toContain('✓');
    expect(screen.getByText('Đây là nốt Rê. Bạn vừa thổi được nốt đầu tiên.')).toBeTruthy();
    const diagram = screen.getByRole('img', { name: 'Thế bấm: Bịt kín cả 6 lỗ' });
    expect(diagram.getAttribute('data-holes')).toBe('closed,closed,closed,closed,closed,closed');
    expect(screen.getByText('Bảng bấm tạm thời')).toBeTruthy();
    expect(screen.getByTestId('setup-done').getAttribute('href')).toBe('#/library');
    expect(h.listeners.size).toBe(0); // session ended on the result

    // A reload finds the saved, active profile, so the first-run redirect no longer fires.
    useStorageStore.getState().db?.close();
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

  it('a denied mic shows browser steps and "Thử lại"; "Bỏ qua" goes to the Library', async () => {
    h.engine.start.mockResolvedValueOnce({ ok: false, error: { code: 'mic.denied' } } as never);
    await pickFlute();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Bật micro' })));
    expect(screen.getByRole('alert').getAttribute('data-code')).toBe('mic.denied');
    const help = screen.getByTestId('mic-denied-help');
    expect(help.textContent).toContain('Chrome hoặc Edge');
    expect(help.textContent).toContain('Safari');
    expect(help.textContent).toContain('Firefox');
    expect(screen.getByTestId('setup-skip').getAttribute('href')).toBe('#/library');

    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Thử lại' })));
    expect(h.engine.start).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Bước 3/3')).toBeTruthy();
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
    const stored = await useStorageStore.getState().db!.InstrumentProfile.toArray();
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
