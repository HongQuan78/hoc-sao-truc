import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from '../../core/errors';
import { err, ok } from '../../core/result';
import { DEFAULT_SETTINGS } from '../../core/schemas';

const calls = vi.hoisted(() => ({ rename: vi.fn(), changePassword: vi.fn(), signOut: vi.fn() }));
vi.mock('../../app/auth/session', async (original) => ({ ...(await original<object>()), ...calls }));

import { INITIAL_AUTH_STATE, useAuthStore } from '../../app/auth';
import { useProfileStore } from '../../app/stores/profile-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { useToastStore } from '../../app/toast';
import { SettingsScreen } from './SettingsScreen';

const lan = { id: 'u', email: 'lan@example.com', name: 'Lan' };
const press = (name: string, root: HTMLElement = document.body) => act(async () => fireEvent.click(within(root).getByRole('button', { name })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  for (const call of Object.values(calls)) call.mockReset().mockResolvedValue(ok(undefined));
  useAuthStore.setState({ ...INITIAL_AUTH_STATE, status: 'signedIn', user: lan });
  useSettingsStore.setState({ settings: DEFAULT_SETTINGS, loaded: true });
  useProfileStore.setState({ profiles: [], loaded: true });
  useToastStore.setState({ queue: [], held: false });
});

describe('Settings → Tài khoản', () => {
  it('comes first for a signed-in learner and is absent for a guest', () => {
    const { unmount } = render(<SettingsScreen />);
    const index = within(screen.getByRole('navigation')).getAllByRole('button');
    expect(index[0].textContent).toBe('Tài khoản');
    expect(index[0].getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('account-email').textContent).toBe('lan@example.com');
    act(() => useAuthStore.setState({ status: 'signedOut', user: null }));
    expect(screen.queryByTestId('settings-account')).toBeNull();
    expect(within(screen.getByRole('navigation')).getAllByRole('button')[0].getAttribute('aria-current')).toBe('true');
    unmount();
  });

  it('saves the display name; an empty one is refused in place', async () => {
    render(<SettingsScreen />);
    const card = screen.getByTestId('settings-account');
    type('Tên hiển thị', '  ');
    await press('Lưu', card);
    const input = screen.getByLabelText('Tên hiển thị');
    expect(document.activeElement).toBe(input);
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Nhập tên, tối đa 60 ký tự.');
    expect(calls.rename).not.toHaveBeenCalled();
    type('Tên hiển thị', ' Lan Nguyễn ');
    await press('Lưu', card);
    expect(calls.rename).toHaveBeenCalledWith('Lan Nguyễn');
    expect(within(card).getByText('Đã lưu.')).toBeTruthy();
  });

  it('changes the password in a dialog; a wrong current one is refused on its field', async () => {
    render(<SettingsScreen />);
    await press('Đổi mật khẩu');
    const dialog = screen.getByTestId('account-password');
    expect(document.activeElement).toBe(screen.getByLabelText('Mật khẩu hiện tại'));
    type('Mật khẩu hiện tại', 'wrong');
    type('Mật khẩu mới', 'short');
    await press('Đổi mật khẩu', dialog);
    expect(document.activeElement).toBe(screen.getByLabelText('Mật khẩu mới'));
    expect(calls.changePassword).not.toHaveBeenCalled();

    calls.changePassword.mockResolvedValueOnce(err(appError('auth.wrongPassword')));
    type('Mật khẩu mới', 'mat-khau-moi');
    await press('Đổi mật khẩu', dialog);
    expect(document.activeElement).toBe(screen.getByLabelText('Mật khẩu hiện tại'));
    expect(within(dialog).getByText('Mật khẩu hiện tại chưa đúng.')).toBeTruthy();

    type('Mật khẩu hiện tại', 'sao-truc-2026');
    await press('Đổi mật khẩu', dialog);
    expect(calls.changePassword).toHaveBeenLastCalledWith({ currentPassword: 'sao-truc-2026', newPassword: 'mat-khau-moi' });
    expect(screen.queryByTestId('account-password')).toBeNull();
    expect(useToastStore.getState().queue[0].message).toBe('Đã đổi mật khẩu.');
  });

  it('signs out', async () => {
    render(<SettingsScreen />);
    await press('Đăng xuất');
    expect(calls.signOut).toHaveBeenCalledOnce();
  });
});
