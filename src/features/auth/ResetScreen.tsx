/** Password reset: `#/reset` asks for the mail, `#/reset?token=…` (the mailed link) sets the new password and signs in. */
import { useState } from 'react';
import { requestReset, resetPassword } from '../../app/auth';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs, useRouteQuery } from '../../app/router';
import { PASSWORD_MAX, PASSWORD_MIN } from '../../core/api/auth';
import type { AppError } from '../../core/errors';
import { Button, ButtonLink, MailIcon, Notice, TextField } from '../../ui';
import { AuthCard, AuthDone, useLeaveWhenSignedIn } from './AuthCard';
import { emailRule, newPasswordRule, useForm } from './use-form';

function BackToSignIn() {
  const t = useT();
  return (
    <p className="auth-card__alt">
      <a className="auth-link" href={hrefs.signin()}>
        {t('auth.backToSignIn')}
      </a>
    </p>
  );
}

function RequestReset() {
  const t = useT();
  const [error, setError] = useState<AppError | null>(null);
  const [sent, setSent] = useState(false);
  const form = useForm({ email: emailRule }, async ({ email }) => {
    setError(null);
    const r = await requestReset(email.trim());
    if (r.ok) setSent(true);
    else setError(r.error);
  });

  if (sent) {
    return (
      <AuthDone title={t('auth.check.title')} icon={<MailIcon />} testId="auth-reset-sent">
        <p className="auth-card__lead">{t('auth.reset.sent')}</p>
        <BackToSignIn />
      </AuthDone>
    );
  }
  return (
    <AuthCard title={t('auth.reset.title')} lead={t('auth.reset.lead')} testId="auth-reset-request">
      <form className="auth-form" noValidate onSubmit={form.onSubmit}>
        <TextField
          {...form.bind('email')}
          label={t('auth.field.email')}
          type="email"
          name="email"
          autoComplete="username"
          error={form.errors.email ? t(form.errors.email) : null}
        />
        {error && <ErrorNotice error={error} />}
        <Button type="submit" variant="primary" className="auth-card__wide" busy={form.busy} busyLabel={t('auth.sending')}>
          {t('auth.reset.send')}
        </Button>
      </form>
      <BackToSignIn />
    </AuthCard>
  );
}

function NewPassword({ token }: { token: string }) {
  const t = useT();
  const [error, setError] = useState<AppError | null>(null);
  const form = useForm({ password: newPasswordRule }, async ({ password }) => {
    setError(null);
    const r = await resetPassword({ token, newPassword: password });
    if (!r.ok) setError(r.error);
  });
  return (
    <AuthCard title={t('auth.reset.newTitle')} lead={t('auth.reset.newLead')} testId="auth-reset-new">
      {error?.code === 'auth.linkExpired' && (
        <Notice
          tone="err"
          role="alert"
          data-testid="auth-link-expired"
          action={
            <ButtonLink href={hrefs.reset()}>
              {t('auth.newLink')}
            </ButtonLink>
          }
        >
          <p>{t('auth.linkExpired')}</p>
        </Notice>
      )}
      <form className="auth-form" noValidate onSubmit={form.onSubmit}>
        <TextField
          {...form.bind('password')}
          label={t('auth.field.newPassword')}
          type="password"
          name="new-password"
          autoComplete="new-password"
          hint={t('auth.field.passwordRule', { min: PASSWORD_MIN, max: PASSWORD_MAX })}
          reveal={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
          error={form.errors.password ? t(form.errors.password, { min: PASSWORD_MIN, max: PASSWORD_MAX }) : null}
        />
        {error && error.code !== 'auth.linkExpired' && <ErrorNotice error={error} />}
        <Button type="submit" variant="primary" className="auth-card__wide" busy={form.busy} busyLabel={t('auth.saving')}>
          {t('auth.reset.save')}
        </Button>
      </form>
    </AuthCard>
  );
}

export function ResetScreen() {
  useLeaveWhenSignedIn();
  const token = useRouteQuery('token');
  return token ? <NewPassword key={token} token={token} /> : <RequestReset />;
}
