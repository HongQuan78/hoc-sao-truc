import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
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
