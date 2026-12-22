import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { appError, type AppError, type ErrorCode } from '../../core/errors';
import { err, ok, type Result } from '../../core/result';
import { DEFAULT_DEVICE_SETTINGS } from '../../core/schemas';

/** The session calls are faked; the store behind them is real. */
const calls = vi.hoisted(() => ({
  signIn: vi.fn(),
  signUp: vi.fn(),
  signOut: vi.fn(),
  resendVerification: vi.fn(),
  requestReset: vi.fn(),
  resetPassword: vi.fn(),
  leaveAuthScreens: vi.fn(),
}));
vi.mock('../../app/auth/session', async (original) => ({ ...(await original<object>()), ...calls }));

import { closePrompt, INITIAL_AUTH_STATE, requireSignIn, useAuthStore } from '../../app/auth';
import { useDeviceSettingsStore } from '../../app/stores/device-settings-store';
import { AccountControl, initialsOf } from './AccountControl';
import { ResetScreen } from './ResetScreen';
import { SignInPrompt } from './SignInPrompt';
import { SignInScreen } from './SignInScreen';
import { SignUpScreen } from './SignUpScreen';

const fails = (code: ErrorCode): Result<void, AppError> => err(appError(code));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const submit = (name: string) => act(async () => fireEvent.click(screen.getByRole('button', { name })));
/** The text `aria-describedby` points at. */
const described = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ')
    .trim();

beforeEach(() => {
  for (const call of Object.values(calls)) call.mockReset().mockResolvedValue(ok(undefined));
  useAuthStore.setState(INITIAL_AUTH_STATE);
  useDeviceSettingsStore.setState({ device: DEFAULT_DEVICE_SETTINGS, loaded: true });
});

afterEach(() => {
  vi.useRealTimers();
  window.location.hash = '';
});

describe('Sign in', () => {
  it('an empty submit focuses the first invalid field, with its error linked', async () => {
    render(<SignInScreen />);
    await submit('Đăng nhập');
    const email = screen.getByLabelText('Email');
    expect(document.activeElement).toBe(email);
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(described(email)).toContain('Nhập một địa chỉ email');
    expect(described(screen.getByLabelText('Mật khẩu'))).toBe('Nhập mật khẩu.');
    expect(calls.signIn).not.toHaveBeenCalled();
    type('Email', 'lan@example.com');
    await submit('Đăng nhập');
    expect(document.activeElement).toBe(screen.getByLabelText('Mật khẩu'));
  });

  it('wrong email or password: one sentence, both fields red, focus on email', async () => {
    calls.signIn.mockResolvedValue(fails('auth.invalidCredentials'));
    render(<SignInScreen />);
    type('Email', ' lan@example.com ');
    type('Mật khẩu', 'wrong-password');
    await submit('Đăng nhập');
    expect(calls.signIn).toHaveBeenCalledWith({ email: 'lan@example.com', password: 'wrong-password' });
    expect(screen.getAllByText('Email hoặc mật khẩu chưa đúng.')).toHaveLength(1);
    const [email, password] = [screen.getByLabelText('Email'), screen.getByLabelText('Mật khẩu')];
    expect(document.activeElement).toBe(email);
    for (const el of [email, password]) {
      expect(el.getAttribute('aria-invalid')).toBe('true');
      expect(described(el)).toBe('Email hoặc mật khẩu chưa đúng.');
    }
    type('Mật khẩu', 'again');
    expect(screen.queryByText('Email hoặc mật khẩu chưa đúng.')).toBeNull();
  });

  it('unverified: says so and "Gửi lại email" leads to "Kiểm tra email"', async () => {
    calls.signIn.mockResolvedValue(fails('auth.unverified'));
    render(<SignInScreen />);
    type('Email', 'lan@example.com');
    type('Mật khẩu', 'sao-truc-2026');
    await submit('Đăng nhập');
    expect(screen.getByTestId('auth-unverified').textContent).toContain('Email chưa được xác nhận.');
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    await submit('Gửi lại email');
    expect(calls.resendVerification).toHaveBeenCalledWith('lan@example.com');
    expect(screen.getByTestId('auth-check-email').textContent).toContain('lan@example.com');
  });

  it('too many tries and an unreachable server show their own next step', async () => {
    calls.signIn.mockResolvedValue(fails('auth.rateLimited'));
    render(<SignInScreen />);
    type('Email', 'lan@example.com');
    type('Mật khẩu', 'x');
    await submit('Đăng nhập');
    expect(screen.getByRole('alert').textContent).toContain('Thử lại sau ít phút nhé.');
    calls.signIn.mockResolvedValue(fails('network.offline'));
    await submit('Đăng nhập');
    expect(screen.getByRole('alert').textContent).toContain('Chưa kết nối được máy chủ');
  });

  it('while signing in the button is busy, keeps its label for width, and a second submit does nothing', async () => {
    let done = (_: unknown) => {};
    calls.signIn.mockReturnValue(new Promise((resolve) => (done = resolve)));
    render(<SignInScreen />);
    type('Email', 'lan@example.com');
    type('Mật khẩu', 'x');
    await submit('Đăng nhập');
    const button = screen.getByRole('button', { name: 'Đang đăng nhập' });
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.hasAttribute('disabled')).toBe(false);
    await submit('Đang đăng nhập');
    expect(calls.signIn).toHaveBeenCalledOnce();
    await act(async () => done(ok(undefined)));
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeTruthy();
  });

  it('after the verification link: "Email đã được xác nhận.", gone on the next visit', () => {
    useAuthStore.setState({ linkResult: 'verified' });
    const { unmount } = render(<SignInScreen />);
    expect(screen.getByRole('status').textContent).toBe('Email đã được xác nhận.');
    unmount();
    render(<SignInScreen />);
    expect(screen.queryByText('Email đã được xác nhận.')).toBeNull();
  });

  it('an expired link: "Gửi link mới" needs the address first', async () => {
    useAuthStore.setState({ linkResult: 'expired' });
    render(<SignInScreen />);
    expect(screen.getByRole('alert').textContent).toContain('Link đã hết hạn.');
    await submit('Gửi link mới');
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    expect(calls.resendVerification).not.toHaveBeenCalled();
    type('Email', 'lan@example.com');
    await submit('Gửi link mới');
    expect(calls.resendVerification).toHaveBeenCalledWith('lan@example.com');
    expect(screen.getByRole('heading', { name: 'Kiểm tra email' })).toBeTruthy();
  });

  it('leaves once signed in, also when already signed in', () => {
    useAuthStore.setState({ status: 'signedIn', user: { id: 'u', email: 'a@b.vn', name: 'Lan' } });
    render(<SignInScreen />);
    expect(calls.leaveAuthScreens).toHaveBeenCalled();
  });

  it('shows and hides the password; no Google button', () => {
    render(<SignInScreen />);
    const password = screen.getByLabelText('Mật khẩu') as HTMLInputElement;
    fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(password.type).toBe('text');
    fireEvent.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
    expect(password.type).toBe('password');
    expect(document.body.textContent).not.toMatch(/Google/);
  });
});

describe('Sign up', () => {
  const fill = () => {
    type('Tên hiển thị', 'Lan');
    type('Email', 'lan@example.com');
    type('Mật khẩu', 'sao-truc-2026');
  };

  it('shows the password rule before typing, and checks a field when it is left', () => {
    render(<SignUpScreen />);
    const password = screen.getByLabelText('Mật khẩu');
    expect(described(password)).toBe('Từ 8 đến 128 ký tự.');
    fireEvent.blur(password); // untouched: nothing to say
    expect(password.getAttribute('aria-invalid')).toBeNull();
    type('Mật khẩu', 'short');
    fireEvent.blur(password);
    expect(described(password)).toBe('Mật khẩu cần từ 8 đến 128 ký tự.');
    type('Email', 'lan');
    fireEvent.blur(screen.getByLabelText('Email'), { relatedTarget: screen.getByRole('button', { name: 'Đăng ký' }) });
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBeNull();
  });

  it('ends on "Kiểm tra email" with a 60 s resend cooldown', async () => {
    vi.useFakeTimers();
    render(<SignUpScreen />);
    fill();
    await submit('Đăng ký');
    expect(calls.signUp).toHaveBeenCalledWith({ name: 'Lan', email: 'lan@example.com', password: 'sao-truc-2026' });
    const heading = screen.getByRole('heading', { name: 'Kiểm tra email' });
    expect(document.activeElement).toBe(heading);
    expect(screen.getByText('lan@example.com')).toBeTruthy();
    const resend = screen.getByTestId('auth-resend');
    expect([resend.textContent, resend.hasAttribute('disabled')]).toEqual(['Gửi lại sau 60 giây', true]);
    act(() => void vi.advanceTimersByTime(59_000));
    expect(resend.textContent).toBe('Gửi lại sau 1 giây');
    act(() => void vi.advanceTimersByTime(1_000));
    await submit('Gửi lại email');
    expect(calls.resendVerification).toHaveBeenCalledWith('lan@example.com');
    expect(screen.getByRole('status').textContent).toBe('Đã gửi lại email.');
    expect(screen.getByTestId('auth-resend').textContent).toBe('Gửi lại sau 60 giây');
    // For a learner who opened the link on their phone.
    expect(screen.getByRole('link', { name: 'Đăng nhập' }).getAttribute('href')).toBe('#/signin');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký lại' }));
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'lan@example.com');
  });

  it('a refused resend says why and can be tried again', async () => {
    vi.useFakeTimers();
    render(<SignUpScreen />);
    fill();
    await submit('Đăng ký');
    act(() => void vi.advanceTimersByTime(60_000));
    calls.resendVerification.mockResolvedValue(fails('auth.rateLimited'));
    await submit('Gửi lại email');
    expect(screen.getByRole('alert').textContent).toContain('Thử lại sau ít phút nhé.');
    expect(screen.getByTestId('auth-resend').hasAttribute('disabled')).toBe(false);
  });
});

describe('Reset', () => {
  it('asks for the mail without saying whether the account exists', async () => {
    window.location.hash = '#/reset';
    render(<ResetScreen />);
    type('Email', 'lan@example.com');
    await submit('Gửi link đặt lại');
    expect(calls.requestReset).toHaveBeenCalledWith('lan@example.com');
    expect(screen.getByText('Nếu email này có tài khoản, mình đã gửi link đặt lại.')).toBeTruthy();
  });

  it('with a token: sets the password; a used link offers a new one', async () => {
    window.location.hash = '#/reset?token=abc';
    render(<ResetScreen />);
    calls.resetPassword.mockResolvedValue(fails('auth.linkExpired'));
    type('Mật khẩu mới', 'mat-khau-moi');
    await submit('Lưu và đăng nhập');
    expect(calls.resetPassword).toHaveBeenCalledWith({ token: 'abc', newPassword: 'mat-khau-moi' });
    expect(screen.getByRole('alert').textContent).toContain('Link đã hết hạn.');
    expect(screen.getByRole('link', { name: 'Gửi link mới' }).getAttribute('href')).toBe('#/reset');
  });
});

describe('Guest prompt', () => {
  it('is a dialog named after the action, with a way out', async () => {
    render(<SignInPrompt />);
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void requireSignIn('import'));
    const dialog = screen.getByRole('dialog', { name: 'Đăng nhập để lưu bài' });
    expect(dialog.textContent).toContain('Bài bạn thêm được lưu vào tài khoản, mở được trên mọi máy.');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Để sau' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => void requireSignIn('import'));
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập bằng email' }));
    expect(window.location.hash).toBe('#/signin');
    expect(screen.queryByRole('dialog')).toBeNull();
    act(() => closePrompt());
  });
});

describe('Account control', () => {
  it('guest: a link to sign in; nothing until the device settings are read', () => {
    useDeviceSettingsStore.setState({ loaded: false });
    render(<AccountControl online />);
    expect(screen.queryByRole('link')).toBeNull();
    act(() => useDeviceSettingsStore.setState({ loaded: true }));
    expect(screen.getByRole('link', { name: 'Đăng nhập' }).getAttribute('href')).toBe('#/signin');
  });

  it('signed in: initials, name and email, and the menu', async () => {
    useAuthStore.setState({ status: 'signedIn', user: { id: 'u', email: 'lan@example.com', name: 'Lan Nguyễn' } });
    render(<AccountControl online />);
    const button = screen.getByRole('button', { name: 'Tài khoản của Lan Nguyễn' });
    expect(button.textContent).toBe('LN');
    fireEvent.click(button);
    expect(screen.getByRole('menu').textContent).toContain('lan@example.com');
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Bài của tôi', 'Cài đặt', 'Đăng xuất']);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Đăng xuất' }));
    await waitFor(() => expect(calls.signOut).toHaveBeenCalledOnce());
  });

  it('a last-signed-in device offline: a grey avatar with the reason', () => {
    useDeviceSettingsStore.setState({ device: { ...DEFAULT_DEVICE_SETTINGS, lastSignedIn: true } });
    render(<AccountControl online={false} />);
    const button = screen.getByRole('button', { name: 'Tài khoản' });
    expect(button.title).toBe('Ngoại tuyến — bài của bạn sẽ hiện khi có mạng');
    expect(button.className).toContain('avatar--offline');
  });

  it('initials', () => {
    expect(['Lan', 'Nguyễn Thị Lan', '  đức  ', ''].map(initialsOf)).toEqual(['L', 'NL', 'Đ', '']);
  });
});
