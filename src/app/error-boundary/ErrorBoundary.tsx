import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import type { ErrorCode } from '../../core/errors';
import { useT } from '../i18n';
import { hrefs } from '../router';
import { buildDiagnostics, copyDiagnostics, recordErrorCode } from './diagnostics';
import { AlertGlyph, BrandTileGlyph, CheckGlyph, ChevronGlyph, CopyGlyph, LibraryGlyph, RefreshGlyph, ShieldGlyph } from './glyphs';

type CopyState = 'idle' | 'copied' | 'failed';

/** "Về thư viện" from a crash: the Library route, then a fresh page. */
function goHome(): void {
  window.location.hash = hrefs.library();
  window.location.reload();
}

/**
 * The crash page (key-states-errors mock → "Lỗi chung"; EXPERIENCE.md →
 * Unexpected error): a lockup-only bar with "Dữ liệu của bạn vẫn an toàn trên
 * máy này", then a centred card with a red icon tile, "Có lỗi khi mở trang
 * này.", the reassurance, "Tải lại trang" (primary) and "Về thư viện" (ghost),
 * the copy-diagnostics link-button with its status, and a closed "Chi tiết kỹ
 * thuật" disclosure (error code and app version). Raw exception text is never
 * shown. Hand-written markup: app/ cannot import ui/.
 */
export function ErrorScreen({ code }: { code: ErrorCode }) {
  const t = useT();
  const [copy, setCopy] = useState<CopyState>('idle');
  const appVersion = buildDiagnostics().appVersion;
  return (
    <div className="error-screen" data-testid="error-screen">
      <header className="app-top-bar" data-variant="lockup">
        <span className="brand-lockup">
          <BrandTileGlyph />
          <span className="brand-lockup__name">{t('app.name')}</span>
        </span>
        <p className="error-screen__safe">
          <ShieldGlyph />
          {t('error.boundary.safe')}
        </p>
      </header>
      <main className="error-screen__main" id="main" tabIndex={-1}>
        <div className="state-card" role="alert" data-code={code}>
          <span className="state-card__icon" data-tone="err" aria-hidden="true">
            <AlertGlyph size={24} />
          </span>
          <h1 className="state-card__title">{t(`error.${code}.title`)}</h1>
          <p className="state-card__body">{t(`error.${code}.next`)}</p>
          <div className="state-card__actions">
            <button type="button" className="button button--primary button--primary-lg" onClick={() => window.location.reload()}>
              <RefreshGlyph />
              {t('app.storage.reload')}
            </button>
            <button type="button" className="button button--ghost button--primary-lg" onClick={goHome}>
              <LibraryGlyph />
              {t('error.boundary.home')}
            </button>
          </div>
          <div className="state-card__copy">
            <button
              type="button"
              className="button button--link"
              onClick={async () => setCopy((await copyDiagnostics()) ? 'copied' : 'failed')}
            >
              <CopyGlyph />
              {t('app.diagnostics.copy')}
            </button>
            <p className="state-card__status" data-state={copy} aria-live="polite">
              {copy === 'copied' && <CheckGlyph />}
              {copy === 'copied' ? t('app.diagnostics.copied') : copy === 'failed' ? t('app.diagnostics.copyFailed') : ''}
            </p>
          </div>
          <details className="state-card__details">
            <summary>
              {t('error.boundary.details')}
              <ChevronGlyph />
            </summary>
            <dl>
              <dt>{t('error.boundary.code')}</dt>
              <dd>
                <code>{code}</code>
              </dd>
              <dt>{t('error.boundary.version')}</dt>
              <dd>
                <code>{appVersion}</code>
              </dd>
            </dl>
          </details>
        </div>
      </main>
    </div>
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
