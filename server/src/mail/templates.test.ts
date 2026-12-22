import { describe, expect, it } from 'vitest';
import { alreadyRegisteredMail, resetMail, verifyMail } from './templates';

const link = 'https://localhost:8443/api/auth/verify-email?token=a.b&callbackURL=%2F%23%2Fsignin';

describe('account mails', () => {
  it.each([
    ['verify', verifyMail, 'Xác nhận email cho Gió Trúc', 'Confirm your email for Gió Trúc'],
    ['reset', resetMail, 'Đặt lại mật khẩu Gió Trúc', 'Reset your Gió Trúc password'],
    ['already registered', alreadyRegisteredMail, 'Bạn đã có tài khoản Gió Trúc', 'You already have a Gió Trúc account'],
  ] as const)('%s: Vietnamese and English, link in text and HTML', (_, make, vi, en) => {
    expect(make('vi', 'lan@example.com', link).subject).toBe(vi);
    const mail = make('en', 'lan@example.com', link);
    expect(mail).toMatchObject({ to: 'lan@example.com', subject: en });
    expect(mail.text).toContain(link);
    expect(mail.html).toContain(`href="${link.replace('&', '&amp;')}"`);
    expect(mail.html).toContain('lang="en"');
  });
});
