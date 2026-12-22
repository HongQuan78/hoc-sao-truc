import { closePrompt, useAuthStore } from '../../app/auth';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { Button, Dialog } from '../../ui';

/** The guest prompt (EXPERIENCE.md → Guest prompt): named after what the guest was about to do. Never an error. */
export function SignInPrompt() {
  const t = useT();
  const prompt = useAuthStore((s) => s.prompt);
  if (prompt === null) return null;
  const go = (href: string) => {
    closePrompt();
    window.location.hash = href;
  };
  return (
    <Dialog
      title={t(`auth.prompt.${prompt}`)}
      closeLabel={t('auth.prompt.close')}
      onClose={closePrompt}
      className="auth-prompt"
      testId="auth-prompt"
      footer={
        <Button variant="ghost" onClick={closePrompt}>
          {t('auth.prompt.later')}
        </Button>
      }
    >
      <p className="auth-prompt__why">{t(`auth.prompt.${prompt}Why`)}</p>
      <Button variant="primary" className="auth-card__wide" onClick={() => go(hrefs.signin())}>
        {t('auth.prompt.email')}
      </Button>
      <p className="auth-card__alt">
        {t('auth.noAccount')}{' '}
        <button type="button" className="auth-link" onClick={() => go(hrefs.signup())}>
          {t('auth.signUp')}
        </button>
      </p>
    </Dialog>
  );
}
