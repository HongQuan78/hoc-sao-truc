/** Sign up (CAP-15): display name, email, password with its rule in view, ending on "Kiểm tra email". */
import { useState } from 'react';
import { signUp } from '../../app/auth';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { PASSWORD_MAX, PASSWORD_MIN } from '../../core/api/auth';
import type { AppError } from '../../core/errors';
import { Button, TextField } from '../../ui';
import { AuthCard, useLeaveWhenSignedIn } from './AuthCard';
import { CheckEmail } from './CheckEmail';
import { emailRule, nameRule, newPasswordRule, useForm } from './use-form';

export function SignUpScreen() {
  const t = useT();
  useLeaveWhenSignedIn();
  const [error, setError] = useState<AppError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm({ name: nameRule, email: emailRule, password: newPasswordRule }, async (values) => {
    setError(null);
    const email = values.email.trim();
    const r = await signUp({ name: values.name.trim(), email, password: values.password });
    if (r.ok) setSentTo(email);
    else setError(r.error);
  });
  const errorOf = (name: 'name' | 'email' | 'password') => {
    const key = form.errors[name];
    return key ? t(key, { min: PASSWORD_MIN, max: PASSWORD_MAX }) : null;
  };

  if (sentTo !== null) return <CheckEmail email={sentTo} onChangeEmail={() => setSentTo(null)} />;

  return (
    <AuthCard title={t('auth.signUp')} lead={t('auth.signUpLead')} testId="auth-signup">
      <form className="auth-form" noValidate onSubmit={form.onSubmit}>
        <TextField {...form.bind('name')} label={t('auth.field.name')} name="name" autoComplete="name" error={errorOf('name')} />
        <TextField {...form.bind('email')} label={t('auth.field.email')} type="email" name="email" autoComplete="username" error={errorOf('email')} />
        <TextField
          {...form.bind('password')}
          label={t('auth.field.password')}
          type="password"
          name="new-password"
          autoComplete="new-password"
          hint={t('auth.field.passwordRule', { min: PASSWORD_MIN, max: PASSWORD_MAX })}
          reveal={{ show: t('auth.showPassword'), hide: t('auth.hidePassword') }}
          error={errorOf('password')}
        />
        {error && <ErrorNotice error={error} />}
        <Button type="submit" variant="primary" className="auth-card__wide" busy={form.busy} busyLabel={t('auth.signingUp')}>
          {t('auth.signUp')}
        </Button>
      </form>
      <p className="auth-card__alt">
        {t('auth.haveAccount')}{' '}
        <a className="auth-link" href={hrefs.signin()}>
          {t('auth.signIn')}
        </a>
      </p>
    </AuthCard>
  );
}
