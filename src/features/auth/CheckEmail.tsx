import { useEffect, useRef, useState } from 'react';
import { resendVerification } from '../../app/auth';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import type { AppError } from '../../core/errors';
import { Button, MailIcon } from '../../ui';
import { AuthDone } from './AuthCard';

export const RESEND_COOLDOWN_S = 60;

/** Seconds until the next resend; counts from a deadline, so a sleeping tab catches up. */
function useCooldown(): [number, () => void] {
  const [until, setUntil] = useState(() => Date.now() + RESEND_COOLDOWN_S * 1000);
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (left === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [left === 0]);
  return [
    left,
    () => {
      setNow(Date.now());
      setUntil(Date.now() + RESEND_COOLDOWN_S * 1000);
    },
  ];
}

/**
 * "Kiểm tra email": a confirmation link went to `email` (or, for a registered
 * address, a note to its owner; the screen is the same). "Đăng nhập" is for a
 * learner who opened the link on another device.
 */
export function CheckEmail({ email, onChangeEmail }: { email: string; onChangeEmail: () => void }) {
  const t = useT();
  const [left, restart] = useCooldown();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [sentAgain, setSentAgain] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const resend = async () => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setSentAgain(false);
    const r = await resendVerification(email);
    running.current = false;
    setBusy(false);
    setError(r.ok ? null : r.error);
    if (!r.ok) return;
    setSentAgain(true);
    restart();
  };

  return (
    <AuthDone title={t('auth.check.title')} icon={<MailIcon />} testId="auth-check-email">
      <p className="auth-card__lead">
        {t('auth.check.sentTo')}
        <strong className="auth-card__address">{email}</strong>
        {t('auth.check.next')}
      </p>
      {error && <ErrorNotice error={error} />}
      <p className="visually-hidden" role="status">
        {sentAgain ? t('auth.check.sentAgain') : ''}
      </p>
      <Button className="auth-card__wide" disabled={left > 0} busy={busy} busyLabel={t('auth.sending')} onClick={() => void resend()} data-testid="auth-resend">
        {left > 0 ? t('auth.check.resendIn', { n: left }) : t('auth.resend')}
      </Button>
      <p className="auth-card__alt">
        {t('auth.check.wrongEmail')}{' '}
        <button type="button" className="auth-link" onClick={onChangeEmail}>
          {t('auth.check.signUpAgain')}
        </button>
      </p>
      <p className="auth-card__alt">
        {t('auth.check.confirmed')}{' '}
        <a className="auth-link" href={hrefs.signin()}>
          {t('auth.signIn')}
        </a>
      </p>
    </AuthDone>
  );
}
