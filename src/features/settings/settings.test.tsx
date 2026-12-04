import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { clearErrorCodes, recentErrorCodes } from '../../app/error-boundary/diagnostics';
import { bootStorage } from '../../app/storage/boot';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useStorageStore } from '../../app/stores/storage-store';
import { DEFAULT_SETTINGS } from '../../core/schemas';
import { SettingsScreen } from './SettingsScreen';

let counter = 0;

beforeEach(async () => {
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: false });
  useProfileStore.setState({ profiles: [], loaded: false });
  await bootStorage(`settings-test-${++counter}`);
  await useProfileStore.getState().create({ name: 'Sáo Rê', tong: 'D', holes: 6 });
});

afterEach(() => {
  useStorageStore.getState().db?.close();
  useStorageStore.setState({ db: null });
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
    fireEvent.change(screen.getByLabelText('Tông của sáo mới'), { target: { value: 'G' } });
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
    const stored = await useStorageStore.getState().db!.InstrumentProfile.toArray();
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
const storedSettings = async () => (await useStorageStore.getState().db!.Settings.toArray())[0];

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
    useStorageStore.getState().db?.close();
    useStorageStore.setState({ db: null });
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
    // A closed connection makes the repository put fail.
    useStorageStore.getState().db!.close();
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
