import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ErrorCode } from '../../core/errors';
import { MicGlyph, MicOffGlyph, RefreshGlyph } from '../error-boundary/glyphs';
import { useT } from '../i18n';
import { BROWSERS, detectBrowser, type BrowserFamily } from './browser';

/** The mic failures the shared card explains. */
export type MicIssueCode = Extract<ErrorCode, 'mic.denied' | 'mic.nodevice' | 'mic.unsupported'>;

const MIC_ISSUES: ReadonlySet<ErrorCode> = new Set<ErrorCode>(['mic.denied', 'mic.nodevice', 'mic.unsupported']);

/** True for an error the MicIssueCard explains (the others stay an ErrorNotice). */
export const isMicIssue = (code: ErrorCode | undefined | null): code is MicIssueCode => !!code && MIC_ISSUES.has(code);

const currentBrowser = (): BrowserFamily => detectBrowser(typeof navigator === 'undefined' ? '' : navigator.userAgent);

function StepList({ family }: { family: BrowserFamily }) {
  const t = useT();
  return (
    <ol className="mic-help__steps">
      <li>{t(`mic.denied.${family}.one`)}</li>
      <li>{t(`mic.denied.${family}.two`)}</li>
      <li>{t(`mic.denied.${family}.three`)}</li>
    </ol>
  );
}

/**
 * Per-browser tabs (Chrome hoặc Edge · Safari · Firefox) over the steps, the
 * detected browser preselected (Chrome when unknown): a `tablist` with a
 * roving tabindex; arrow keys, Home and End move and select.
 */
function DeniedTabs() {
  const t = useT();
  const [family, setFamily] = useState<BrowserFamily>(currentBrowser);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const id = useId();
  const select = (i: number) => {
    setFamily(BROWSERS[i]);
    refs.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = BROWSERS.length;
    let next: number | undefined;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next === undefined) return;
    e.preventDefault();
    select(next);
  };
  return (
    <div className="mic-help mic-help--tabs" data-testid="mic-denied-help" data-variant="tabs" data-browser={family}>
      <div className="segmented mic-help__tabs" role="tablist" aria-label={t('mic.denied.tabs')}>
        {BROWSERS.map((b, i) => (
          <button
            key={b}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            id={`${id}-tab-${b}`}
            className="segmented__option"
            aria-selected={b === family}
            aria-controls={`${id}-panel`}
            tabIndex={b === family ? 0 : -1}
            data-browser={b}
            onClick={() => select(i)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {t(`mic.denied.${b}.title`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" tabIndex={0} id={`${id}-panel`} aria-labelledby={`${id}-tab-${family}`} className="mic-help__panel">
        <StepList family={family} />
      </div>
    </div>
  );
}

/**
 * The per-browser steps alone, for Lesson's compact note: an accordion with
 * the detected browser first, open and tagged "Trình duyệt của bạn".
 */
export function MicDeniedSteps() {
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

export type MicIssueCardProps = {
  code: MicIssueCode;
  /** "Thử lại" (must run inside the click: it opens the mic). Absent when the owner has its own retry (Setup's footer). */
  onRetry?: () => void;
  /** Song only: "Nghe mẫu không cần micro" (back to Nghe). */
  onListenOnly?: () => void;
  /** Kept test ids for the owner's actions (`wait-mic-retry`, `tuner-mic-retry`…). */
  testIds?: { retry?: string; listenOnly?: string };
};

/**
 * One card for every mic failure (key-states-errors mock → Micro): an icon
 * tile (red for denied, amber for no device or an unsupported browser), what
 * happened and what to do, the per-browser tabs when denied, then "Thử lại"
 * and, on Song, "Nghe mẫu không cần micro". Used by Song's mic prompt, the
 * Tuner and Setup step 2. Hand-written button markup (app/ cannot import ui/).
 */
export function MicIssueCard({ code, onRetry, onListenOnly, testIds }: MicIssueCardProps) {
  const t = useT();
  const denied = code === 'mic.denied';
  const showActions = Boolean(onRetry || onListenOnly);
  return (
    <div className="mic-issue" data-testid="mic-issue" data-code={code}>
      <div className="mic-issue__head" role="alert" data-code={code}>
        <span className="mic-issue__icon" data-tone={denied ? 'err' : 'warn'} aria-hidden="true">
          {denied ? <MicOffGlyph /> : <MicGlyph />}
        </span>
        <div className="mic-issue__text">
          <h3 className="mic-issue__title">{t(`error.${code}.title`)}</h3>
          <p className="mic-issue__body">{t(`error.${code}.next`)}</p>
        </div>
      </div>
      {denied && <DeniedTabs />}
      {showActions && (
        <div className="mic-issue__actions">
          {onRetry && (
            <button type="button" className="button button--primary" onClick={onRetry} data-testid={testIds?.retry}>
              <RefreshGlyph />
              {t('mic.issue.retry')}
            </button>
          )}
          {onListenOnly && (
            <button type="button" className="button button--ghost" onClick={onListenOnly} data-testid={testIds?.listenOnly}>
              {t('mic.issue.listenOnly')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
