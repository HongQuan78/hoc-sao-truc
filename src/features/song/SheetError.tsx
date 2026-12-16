import { useState } from 'react';
import { copyDiagnostics } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import type { AppError } from '../../core/errors';
import { AlertIcon, Button, ButtonLink, CheckIcon, CopyIcon, LibraryIcon, RefreshIcon } from '../../ui';

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * The sheet could not be drawn (key-states-errors mock → "Lỗi trong một
 * vùng"): an error card inside the sheet region with a red icon tile, what
 * happened and what to do, "Thử tải lại" (primary, reloads), "Về thư viện"
 * and "Sao chép thông tin lỗi". The top bar, sub-header and panel stay usable.
 */
export function SheetError({ error }: { error: AppError }) {
  const t = useT();
  const [copy, setCopy] = useState<CopyState>('idle');
  return (
    <div className="sheet__status">
      <div className="state-card state-card--region" role="alert" data-code={error.code} data-testid="sheet-error">
        <span className="state-card__icon" data-tone="err" aria-hidden="true">
          <AlertIcon />
        </span>
        <h2 className="state-card__title">{t(`error.${error.code}.title`)}</h2>
        <p className="state-card__body">{t(`error.${error.code}.next`)}</p>
        <div className="state-card__actions">
          <Button variant="primary" icon={<RefreshIcon />} onClick={() => window.location.reload()}>
            {t('song.sheetError.reload')}
          </Button>
          <ButtonLink variant="secondary" href={hrefs.library()} icon={<LibraryIcon />}>
            {t('song.backToLibrary')}
          </ButtonLink>
          <Button variant="ghost" icon={<CopyIcon />} onClick={async () => setCopy((await copyDiagnostics()) ? 'copied' : 'failed')}>
            {t('app.diagnostics.copy')}
          </Button>
        </div>
        <p className="state-card__status" data-state={copy} aria-live="polite">
          {copy === 'copied' && <CheckIcon />}
          {copy === 'copied' ? t('app.diagnostics.copied') : copy === 'failed' ? t('app.diagnostics.copyFailed') : ''}
        </p>
      </div>
    </div>
  );
}
