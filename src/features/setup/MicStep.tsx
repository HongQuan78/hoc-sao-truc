import { useState } from 'react';
import { engine } from '../../app/audio-engine';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import type { AppError } from '../../core/errors';
import { isMicIssue, MicIssueCard } from '../../app/mic';
import { ErrorNotice } from '../../app/error-boundary';
import { ButtonLink, MicIcon, ShieldIcon } from '../../ui';
import { SetupFooter, StepHeading } from './step-parts';

const HOW_TO = ['setup.mic.howOne', 'setup.mic.howTwo', 'setup.mic.howThree'] as const;

/**
 * Step 2: the mic, explained before the browser asks. The AudioContext is
 * created inside the "Bật micro" tap, through `engine.start()` (AD-2). A
 * failure never throws: it shows the shared mic issue card (with the browser
 * tabs when denied) and "Thử lại", and the Library stays reachable.
 */
export function MicStep({ onNext, onBack }: { onNext: () => void; onBack: () => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<AppError | null>(null);

  const onTap = () => {
    // Synchronous inside the click: the engine creates/resumes the context here.
    const pending = engine.start();
    setBusy(true);
    void pending.then((r) => {
      setBusy(false);
      if (r.ok) onNext();
      else setError(r.error);
    });
  };

  return (
    <div className="setup-card" data-testid="setup-mic-step">
      <div className="setup-card__body">
        <div className="setup-mic">
          <div>
            <span className="setup-icon-xl" aria-hidden="true">
              <MicIcon />
            </span>
            <StepHeading kicker={t('setup.kicker', { step: 2, name: t('setup.steps.mic') })} title={t('setup.mic.prompt')} lead={t('setup.mic.lead')} />
            <ol className="setup-howto">
              {HOW_TO.map((key, i) => (
                <li key={key}>
                  <span className="setup-howto__num" aria-hidden="true">
                    {i + 1}
                  </span>
                  {t(key)}
                </li>
              ))}
            </ol>
          </div>
          <figure className="setup-perm">
            {/* A generic, token-drawn permission box (no browser branding); the caption says what it is. */}
            <div className="setup-perm__box" aria-hidden="true">
              <p className="setup-perm__site">{t('setup.mic.permSite')}</p>
              <p className="setup-perm__use">
                <MicIcon />
                {t('setup.mic.permUse')}
              </p>
              <div className="setup-perm__buttons">
                <span>{t('setup.mic.permBlock')}</span>
                <span className="setup-perm__allow">{t('setup.mic.permAllow')}</span>
              </div>
            </div>
            <figcaption className="setup-caption">{t('setup.mic.permCaption')}</figcaption>
          </figure>
        </div>
        {/* The footer's primary is the retry, so the card carries no actions of its own. */}
        {error && (isMicIssue(error.code) ? <MicIssueCard code={error.code} /> : <ErrorNotice error={error} />)}
        <div className="setup-privacy">
          <span className="setup-privacy__icon" aria-hidden="true">
            <ShieldIcon />
          </span>
          <div>
            <p className="setup-privacy__title">{t('setup.mic.privacyTitle')}</p>
            <p>{t('setup.mic.privacy')}</p>
          </div>
        </div>
      </div>
      <SetupFooter
        onBack={onBack}
        backDisabled={busy}
        actions={
          <ButtonLink
            variant="ghost"
            href={hrefs.library()}
            aria-disabled={busy || undefined}
            // While the permission prompt is open, leaving would let the pending start jump to step 3.
            onClick={busy ? (e) => e.preventDefault() : undefined}
            data-testid="setup-mic-later"
          >
            {error ? t('setup.skipStep') : t('setup.mic.later')}
          </ButtonLink>
        }
        primary={{
          label: busy ? t('setup.mic.starting') : error ? t('setup.mic.retry') : t('setup.mic.start'),
          icon: busy ? <span className="setup-spinner" aria-hidden="true" /> : null,
          onClick: onTap,
          disabled: busy,
          testId: 'setup-mic',
        }}
      />
    </div>
  );
}
