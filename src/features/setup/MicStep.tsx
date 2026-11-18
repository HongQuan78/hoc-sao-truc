import { useState } from 'react';
import { engine } from '../../app/audio-engine';
import { useT } from '../../app/i18n';
import type { AppError } from '../../core/errors';
import { detectBrowser, BROWSERS, type BrowserFamily } from './browser';
import { ErrorNotice } from '../../app/error-boundary';

function DeniedSteps({ family }: { family: BrowserFamily }) {
  const t = useT();
  return (
    <div className="stack" data-browser={family}>
      <p className="type-title">{t(`setup.mic.denied.${family}.title`)}</p>
      <ol className="setup__steps type-body-md">
        <li>{t(`setup.mic.denied.${family}.one`)}</li>
        <li>{t(`setup.mic.denied.${family}.two`)}</li>
        <li>{t(`setup.mic.denied.${family}.three`)}</li>
      </ol>
    </div>
  );
}

/** Browser-specific text steps for a denied mic (no screenshots); the detected browser first. */
export function MicDeniedHelp() {
  const t = useT();
  const family = detectBrowser(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  return (
    <div className="stack" data-testid="mic-denied-help">
      <p className="type-body-md">{t('setup.mic.denied.intro')}</p>
      <DeniedSteps family={family} />
      <details>
        <summary className="type-label">{t('setup.mic.denied.other')}</summary>
        <div className="stack">
          {BROWSERS.filter((b) => b !== family).map((b) => (
            <DeniedSteps key={b} family={b} />
          ))}
        </div>
      </details>
    </div>
  );
}

/**
 * Step 2: the mic. The AudioContext is created inside the "Bật micro" tap,
 * through `engine.start()` (AD-2). A failure never throws: it shows the
 * i18n error (and, when denied, the browser steps) with "Thử lại".
 */
export function MicStep({ onNext }: { onNext: () => void }) {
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
    <div className="stack">
      <h2 className="type-headline-md">{t('setup.mic.prompt')}</h2>
      <p className="type-body-md muted">{t('setup.mic.privacy')}</p>
      {error && <ErrorNotice error={error} />}
      {error?.code === 'mic.denied' && <MicDeniedHelp />}
      <div className="row">
        <button type="button" className="button button--primary" onClick={onTap} disabled={busy} data-testid="setup-mic">
          {busy ? t('setup.mic.starting') : error ? t('setup.mic.retry') : t('setup.mic.start')}
        </button>
      </div>
    </div>
  );
}
