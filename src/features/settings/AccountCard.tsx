/**
 * "Tài khoản" (CAP-15), first in Settings for a signed-in learner: display
 * name, email (read-only), "Đổi mật khẩu" and "Đăng xuất". Deleting the account
 * waits for the privacy decision.
 */
import { useId, useRef, useState, type FormEvent } from 'react';
import { changePassword, rename, signOut } from '../../app/auth';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { toast } from '../../app/toast';
import { DISPLAY_NAME_MAX, isValidDisplayName, isValidPassword, PASSWORD_MAX, PASSWORD_MIN, type AuthUser } from '../../core/api/auth';
import type { AppError } from '../../core/errors';
import { Button, Dialog, PersonIcon, TextField } from '../../ui';
import { SettingsRow, SettingsSection } from './SettingsCard';

function NameRow({ user }: { user: AuthUser }) {
  const t = useT();
  const [name, setName] = useState(user.name);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'invalid'>('idle');
  const [error, setError] = useState<AppError | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const errorId = useId();

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (state === 'saving') return;
    setError(null);
    if (!isValidDisplayName(name)) {
      setState('invalid');
      input.current?.focus();
      return;
    }
    setState('saving');
    const r = await rename(name.trim());
    setState(r.ok ? 'saved' : 'idle');
    if (!r.ok) setError(r.error);
  };

  return (
    <SettingsRow
      label={t('account.name')}
      help={t('account.nameHelp')}
      control={(ids) => (
        <form className="account-name" noValidate onSubmit={(e) => void save(e)}>
          <input
            ref={input}
            className="settings-input account-name__input"
            name="name"
            autoComplete="name"
            value={name}
            aria-labelledby={ids.labelId}
            aria-describedby={state === 'invalid' ? errorId : ids.helpId}
            aria-invalid={state === 'invalid' || undefined}
            onChange={(e) => {
              setName(e.target.value);
              if (state !== 'saving') setState('idle');
            }}
          />
          <Button type="submit" busy={state === 'saving'} busyLabel={t('auth.saving')}>
            {t('account.save')}
          </Button>
        </form>
      )}
    >
      {state === 'invalid' && (
        <p id={errorId} className="settings-row__status account-name__error">
          {t('auth.field.nameInvalid', { max: DISPLAY_NAME_MAX })}
        </p>
      )}
      <p className="settings-row__status" role="status">
        {state === 'saved' ? t('account.saved') : ''}
      </p>
      {error && <ErrorNotice error={error} />}
    </SettingsRow>
  );
}

/** Asks for the current password and the new one. Other devices are signed out by the server. */
function ChangePasswordDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const formId = useId();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [problem, setProblem] = useState<{ field: 'current' | 'next'; key: string } | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const currentRef = useRef<HTMLInputElement>(null);
  const nextRef = useRef<HTMLInputElement>(null);
  const reveal = { show: t('auth.showPassword'), hide: t('auth.hidePassword') };
  const limits = { min: PASSWORD_MIN, max: PASSWORD_MAX };

  const refuse = (field: 'current' | 'next', key: string) => {
    setProblem({ field, key });
    (field === 'current' ? currentRef : nextRef).current?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setProblem(null);
    if (current === '') return refuse('current', 'auth.field.passwordMissing');
    if (!isValidPassword(next)) return refuse('next', 'auth.field.passwordInvalid');
    setBusy(true);
    const r = await changePassword({ currentPassword: current, newPassword: next });
    setBusy(false);
    if (r.ok) {
      onClose();
      toast.show({ message: t('account.passwordChanged'), detail: t('account.passwordChangedDetail') });
    } else if (r.error.code === 'auth.wrongPassword') refuse('current', 'account.wrongPassword');
    else setError(r.error);
  };

  const errorOf = (field: 'current' | 'next') => (problem?.field === field ? t(problem.key, limits) : null);
  return (
    <Dialog
      title={t('account.changePassword')}
      closeLabel={t('account.close')}
      onClose={onClose}
      initialFocusRef={currentRef}
      className="account-password"
      testId="account-password"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('account.cancel')}
          </Button>
          <Button variant="primary" type="submit" form={formId} busy={busy} busyLabel={t('auth.saving')}>
            {t('account.changePassword')}
          </Button>
        </>
      }
    >
      <form id={formId} className="auth-form" noValidate onSubmit={(e) => void submit(e)}>
        <TextField
          label={t('account.currentPassword')}
          type="password"
          name="current-password"
          autoComplete="current-password"
          value={current}
          onChange={(v) => {
            setCurrent(v);
            setProblem(null);
          }}
          reveal={reveal}
          inputRef={currentRef}
          error={errorOf('current')}
        />
        <TextField
          label={t('auth.field.newPassword')}
          type="password"
          name="new-password"
          autoComplete="new-password"
          value={next}
          onChange={(v) => {
            setNext(v);
            setProblem(null);
          }}
          reveal={reveal}
          hint={t('auth.field.passwordRule', limits)}
          inputRef={nextRef}
          error={errorOf('next')}
        />
        {error && <ErrorNotice error={error} />}
      </form>
    </Dialog>
  );
}

export function AccountCard({ id, user }: { id: string; user: AuthUser }) {
  const t = useT();
  const [changing, setChanging] = useState(false);
  return (
    <SettingsSection id={id} testId="settings-account" title={t('settings.section.account')} icon={<PersonIcon />}>
      <NameRow key={user.id} user={user} />
      <SettingsRow label={t('auth.field.email')} control={() => <span data-testid="account-email">{user.email}</span>} />
      <SettingsRow
        label={t('auth.field.password')}
        help={t('account.passwordHelp')}
        control={() => <Button onClick={() => setChanging(true)}>{t('account.changePassword')}</Button>}
      />
      <SettingsRow label={t('auth.signOut')} help={t('account.signOutHelp')} control={() => <Button onClick={() => void signOut()}>{t('auth.signOut')}</Button>} />
      {changing && <ChangePasswordDialog onClose={() => setChanging(false)} />}
    </SettingsSection>
  );
}
