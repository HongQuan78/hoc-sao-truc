import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import type { ErrorCode } from '../../core/errors';
import { useT } from '../i18n';
import { copyDiagnostics, recordErrorCode } from './diagnostics';

type CopyState = 'idle' | 'copied' | 'failed';

/** Full-screen, i18n error with "Copy diagnostics". Raw exception text is never shown. */
export function ErrorScreen({ code }: { code: ErrorCode }) {
  const t = useT();
  const [copy, setCopy] = useState<CopyState>('idle');
  return (
    <main className="error-screen" role="alert">
      <h1 className="type-headline-lg">{t(`error.${code}.title`)}</h1>
      <p className="type-body-lg">{t(`error.${code}.next`)}</p>
      <div className="error-screen__actions">
        <button type="button" className="button button--primary" onClick={() => window.location.reload()}>
          {t('app.storage.reload')}
        </button>
        <button
          type="button"
          className="button button--secondary"
          onClick={async () => setCopy((await copyDiagnostics()) ? 'copied' : 'failed')}
        >
          {t('app.diagnostics.copy')}
        </button>
      </div>
      <p className="type-caption" aria-live="polite">
        {copy === 'copied' ? t('app.diagnostics.copied') : copy === 'failed' ? t('app.diagnostics.copyFailed') : ''}
      </p>
    </main>
  );
}

type Props = { children: ReactNode };
type State = { failed: boolean };

/** Top-level boundary (AD-12): records `app.unknown` in memory and shows ErrorScreen. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    recordErrorCode('app.unknown');
    if (import.meta.env.DEV) console.error(error, info.componentStack);
  }

  render() {
    return this.state.failed ? <ErrorScreen code="app.unknown" /> : this.props.children;
  }
}
