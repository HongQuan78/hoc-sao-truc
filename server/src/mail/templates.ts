/**
 * The account mails (story 40) in the learner's app language. Plain, short and
 * without any name they typed: whoever fills in the sign-up form chooses it,
 * and the mail may go to somebody else.
 */
import type { Language } from '../../../src/core/schemas';
import type { Mail } from './mailer';

type Copy = {
  readonly subject: string;
  readonly lines: readonly string[];
  readonly action: string;
  readonly footer: string;
};

type MailKind = 'verify' | 'reset' | 'alreadyRegistered';

const COPY: Record<Language, Record<MailKind, Copy>> = {
  vi: {
    verify: {
      subject: 'Xác nhận email cho Gió Trúc',
      lines: ['Chào bạn,', 'Bấm link dưới đây để xác nhận email và hoàn tất đăng ký. Link dùng được trong 24 giờ.'],
      action: 'Xác nhận email',
      footer: 'Nếu bạn không đăng ký Gió Trúc, cứ bỏ qua thư này.',
    },
    reset: {
      subject: 'Đặt lại mật khẩu Gió Trúc',
      lines: ['Chào bạn,', 'Bấm link dưới đây để đặt mật khẩu mới. Link dùng được một lần, trong 1 giờ.'],
      action: 'Đặt mật khẩu mới',
      footer: 'Nếu bạn không yêu cầu, cứ bỏ qua thư này. Mật khẩu của bạn vẫn như cũ.',
    },
    alreadyRegistered: {
      subject: 'Bạn đã có tài khoản Gió Trúc',
      lines: ['Chào bạn,', 'Có người vừa đăng ký Gió Trúc bằng email này, nhưng bạn đã có tài khoản rồi. Bạn chỉ cần đăng nhập; nếu quên mật khẩu, chọn "Quên mật khẩu?" ở trang đăng nhập.'],
      action: 'Đăng nhập',
      footer: 'Nếu không phải bạn, cứ bỏ qua thư này. Tài khoản của bạn không thay đổi.',
    },
  },
  en: {
    verify: {
      subject: 'Confirm your email for Gió Trúc',
      lines: ['Hello,', 'Click the link below to confirm your email and finish signing up. The link works for 24 hours.'],
      action: 'Confirm email',
      footer: "If you didn't sign up for Gió Trúc, just ignore this email.",
    },
    reset: {
      subject: 'Reset your Gió Trúc password',
      lines: ['Hello,', 'Click the link below to set a new password. The link works once, for 1 hour.'],
      action: 'Set a new password',
      footer: "If you didn't ask for this, just ignore this email. Your password stays the same.",
    },
    alreadyRegistered: {
      subject: 'You already have a Gió Trúc account',
      lines: ['Hello,', 'Someone just signed up for Gió Trúc with this email, but you already have an account. Just sign in; if you forgot your password, choose "Forgot password?" on the sign-in page.'],
      action: 'Sign in',
      footer: "If it wasn't you, just ignore this email. Your account has not changed.",
    },
  },
};

const escapeHtml = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

function build(kind: MailKind, lang: Language, to: string, link: string): Mail {
  const { subject, lines, action, footer } = COPY[lang][kind];
  const text = [...lines, `${action}:\n${link}`, footer].join('\n\n') + '\n';
  const paragraph = (line: string) => `<p>${escapeHtml(line)}</p>`;
  const html =
    `<!doctype html><html lang="${lang}"><body style="font-family:sans-serif;font-size:16px;line-height:1.5;color:#1a1d22">` +
    `${lines.map(paragraph).join('')}<p><a href="${escapeHtml(link)}">${escapeHtml(action)}</a></p>${paragraph(footer)}</body></html>`;
  return { to, subject, text, html };
}

export const verifyMail = (lang: Language, to: string, link: string): Mail => build('verify', lang, to, link);
export const resetMail = (lang: Language, to: string, link: string): Mail => build('reset', lang, to, link);
export const alreadyRegisteredMail = (lang: Language, to: string, link: string): Mail => build('alreadyRegistered', lang, to, link);
