import { useT } from '../i18n';
import { BROWSERS, detectBrowser, type BrowserFamily } from './browser';

function StepList({ family }: { family: BrowserFamily }) {
  const t = useT();
  return (
    <ol className="mic-help__steps type-body-md">
      <li>{t(`mic.denied.${family}.one`)}</li>
      <li>{t(`mic.denied.${family}.two`)}</li>
      <li>{t(`mic.denied.${family}.three`)}</li>
    </ol>
  );
}

function DeniedSteps({ family }: { family: BrowserFamily }) {
  const t = useT();
  return (
    <div className="stack" data-browser={family}>
      <p className="type-title">{t(`mic.denied.${family}.title`)}</p>
      <StepList family={family} />
    </div>
  );
}

const currentBrowser = (): BrowserFamily => detectBrowser(typeof navigator === 'undefined' ? '' : navigator.userAgent);

/**
 * Accordion: one `<details>` per browser, the detected one first, open and
 * tagged "Trình duyệt của bạn"; the others collapsed with their steps. The
 * owner provides the heading and intro around it (Tuner, key-tuner mock).
 */
function DeniedAccordion() {
  const t = useT();
  const family = currentBrowser();
  const ordered = [family, ...BROWSERS.filter((b) => b !== family)];
  return (
    <div className="mic-help mic-help--accordion" data-testid="mic-denied-help" data-variant="accordion">
      {ordered.map((b) => (
        <details key={b} className="mic-help__item" open={b === family} data-browser={b}>
          <summary className="mic-help__summary">
            <span className="mic-help__name">{t(`mic.denied.${b}.title`)}</span>
            {b === family && <span className="mic-help__tag">{t('mic.denied.yours')}</span>}
          </summary>
          <div className="mic-help__body">
            <StepList family={b} />
          </div>
        </details>
      ))}
    </div>
  );
}

/**
 * Browser-specific text steps for a denied mic (no screenshots), the detected
 * browser first. Shared by Setup, Song, Theory and the Tuner (EXPERIENCE.md →
 * Mic denied). `variant="accordion"` is the Tuner's per-browser accordion.
 */
export function MicDeniedHelp({ variant = 'default' }: { variant?: 'default' | 'accordion' } = {}) {
  const t = useT();
  if (variant === 'accordion') return <DeniedAccordion />;
  const family = currentBrowser();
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
