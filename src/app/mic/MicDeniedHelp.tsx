import { useT } from '../i18n';
import { BROWSERS, detectBrowser, type BrowserFamily } from './browser';

function DeniedSteps({ family }: { family: BrowserFamily }) {
  const t = useT();
  return (
    <div className="stack" data-browser={family}>
      <p className="type-title">{t(`mic.denied.${family}.title`)}</p>
      <ol className="mic-help__steps type-body-md">
        <li>{t(`mic.denied.${family}.one`)}</li>
        <li>{t(`mic.denied.${family}.two`)}</li>
        <li>{t(`mic.denied.${family}.three`)}</li>
      </ol>
    </div>
  );
}

/**
 * Browser-specific text steps for a denied mic (no screenshots), the detected
 * browser first. Shared by Setup and the Tuner (EXPERIENCE.md → Mic denied).
 */
export function MicDeniedHelp() {
  const t = useT();
  const family = detectBrowser(typeof navigator === 'undefined' ? '' : navigator.userAgent);
  return (
    <div className="stack" data-testid="mic-denied-help">
      <p className="type-body-md">{t('mic.denied.intro')}</p>
      <DeniedSteps family={family} />
      <details>
        <summary className="type-label">{t('mic.denied.other')}</summary>
        <div className="stack">
          {BROWSERS.filter((b) => b !== family).map((b) => (
            <DeniedSteps key={b} family={b} />
          ))}
        </div>
      </details>
    </div>
  );
}
