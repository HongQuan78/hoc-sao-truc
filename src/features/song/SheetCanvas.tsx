import { useRef } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useSheet } from '../../app/sheet';
import type { Score } from '../../core/schemas';

/** DESIGN.md → sheet-canvas: the staff on a raised card, labels as lyrics under the melody. */
export function SheetCanvas({ score }: { score: Score }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const status = useSheet(score, host);

  return (
    <div className="sheet" role="group" aria-label={t('song.sheet.aria', { title: score.title })} data-state={status.state}>
      {status.state === 'loading' && (
        <p className="type-body-md muted sheet__status" role="status">
          {t('song.sheet.loading')}
        </p>
      )}
      {status.state === 'error' && (
        <div className="stack sheet__status">
          <ErrorNotice error={status.error} />
          <a className="button button--secondary" href={hrefs.library()}>
            {t('song.backToLibrary')}
          </a>
        </div>
      )}
      <div ref={host} className="sheet__canvas" data-testid="sheet-canvas" hidden={status.state === 'error'} />
    </div>
  );
}
