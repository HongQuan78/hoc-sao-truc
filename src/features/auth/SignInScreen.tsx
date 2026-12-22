/**
 * Sign in (CAP-15; key-auth mock, without Google until story 41). Also where a
 * verification link lands: "Email đã được xác nhận.", or "Link đã hết hạn."
 * with "Gửi link mới".
 */
import { useEffect, useId, useState } from 'react';
import { resendVerification, signIn, useAuthStore } from '../../app/auth';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { appError, type AppError } from '../../core/errors';
import { Button, Notice, TextField } from '../../ui';
import { AuthCard, useLeaveWhenSignedIn } from './AuthCard';
import { CheckEmail } from './CheckEmail';
import { emailRule, passwordRule, useForm } from './use-form';

export function SignInScreen() {
  const t = useT();
  useLeaveWhenSignedIn();
  /** Belongs to this visit only: read once, then cleared, so coming back later shows a plain form. */
  const [linkResult] = useState(() => useAuthStore.getState().linkResult);
  const [refused, setRefused] = useState<'credentials' | 'unverified' | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [resending, setResending] = useState(false);
  /** A new confirmation mail went to this address. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const refusedId = useId();

  useEffect(() => useAuthStore.setState({ linkResult: null }), []);

  const form = useForm({ email: emailRule, password: passwordRule }, async ({ email, password }) => {
    setError(null);
    setRefused(null);
    const r = await signIn({ email: email.trim(), password });
    if (r.ok) return;
    if (r.error.code === 'auth.invalidCredentials' || r.error.code === 'auth.unverified') {
      setRefused(r.error.code === 'auth.unverified' ? 'unverified' : 'credentials');
      form.focus('email');
    } else setError(r.error);
  });

  const resend = async () => {
    if (resending || !form.check('email')) return;
    setResending(true);
    setError(null);
    const email = form.values.email.trim();
    const r = await resendVerification(email);
    setResending(false);
    if (r.ok) setSentTo(email);
    else setError(r.error);
  };

  if (sentTo !== null) {
    return (
      <CheckEmail
        email={sentTo}
        onChangeEmail={() => {
          window.location.hash = hrefs.signup();
        }}
      />
    );
  }

  const bindClearing = (name: 'email' | 'password') => {
    const b = form.bind(name);
    return {
      ...b,
      onChange: (value: string) => {
        setRefused(null);
        b.onChange(value);
      },
    };
  };
  const errorOf = (name: 'email' | 'password') => (form.errors[name] ? t(form.errors[name]) : null);

  return (
    <AuthCard title={t('auth.signIn')} lead={t('auth.signInLead')} testId="auth-signin">
      {linkResult === 'verified' && refused === null && (
        <Notice tone="ok" role="status" data-testid="auth-verified">
          <p>{t('auth.verified')}</p>
        </Notice>
      )}
      {linkResult === 'expired' && (
        <Notice
          tone="err"
          role="alert"
          data-testid="auth-link-expired"
          action={
            <Button busy={resending} busyLabel={t('auth.sending')} onClick={() => void resend()}>
              {t('auth.newLink')}
            </Button>
          }
        >
          <p>{t('auth.linkExpired')}</p>
        </Notice>
      )}
      {(linkResult === 'rateLimited' || linkResult === 'failed') && !error && (
        <ErrorNotice error={appError(linkResult === 'rateLimited' ? 'auth.rateLimited' : 'api.failed')} />
      )}
      {refused === 'unverified' && (
        <Notice
          id={refusedId}
          tone="warn"
          role="alert"
          data-testid="auth-unverified"
          action={
            <Button busy={resending} busyLabel={t('auth.sending')} onClick={() => void resend()}>
              {t('auth.resend')}
            </Button>
          }
        >
          <p>{t('auth.unverified')}</p>
        </Notice>
      )}
      <form className="auth-form" noValidate onSubmit={form.onSubmit}>
        <TextField
          {...bindClearing('email')}
          label={t('auth.field.email')}
          type="email"
          name="email"
          autoComplete="username"
          error={errorOf('email')}
          invalid={refused !== null}
          describedBy={refused !== null ? refusedId : undefined}
        />
        <TextField
          {...bindClearing('password')}
          label={t('auth.field.password')}
          type="password"
          name="password"
          autoComplete="current-password"
          reveal={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
          labelEnd={
            <a className="auth-link" href={hrefs.reset()}>
              {t('auth.forgot')}
            </a>
          }
          error={refused === 'credentials' ? t('auth.badCredentials') : errorOf('password')}
          errorId={refused === 'credentials' ? refusedId : undefined}
        />
        {error && <ErrorNotice error={error} />}
        <Button type="submit" variant="primary" className="auth-card__wide" busy={form.busy} busyLabel={t('auth.signingIn')}>
          {t('auth.signIn')}
        </Button>
      </form>
      <p className="auth-card__alt">
        {t('auth.noAccount')}{' '}
        <a className="auth-link" href={hrefs.signup()}>
          {t('auth.signUp')}
        </a>
      </p>
    </AuthCard>
  );
}
