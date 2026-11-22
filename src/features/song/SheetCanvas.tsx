import { useRef, type MouseEvent } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useSheetCursor, useSheetView } from '../../app/sheet';
import { transport } from '../../app/transport';
import type { Score } from '../../core/schemas';

/**
 * DESIGN.md → sheet-canvas: the staff on a raised card, labels as lyrics
 * under the melody, the bamboo play cursor and current-bar wash on top.
 * Tapping a note moves the cursor there (EXPERIENCE.md → Sheet canvas).
 */
export function SheetCanvas({ score }: { score: Score }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  const { status, renderer, drawn } = useSheetView(score, host);
  const keyAtPoint = useSheetCursor(renderer, drawn, { stage, cursor, wash });

  const onTap = (e: MouseEvent<HTMLDivElement>) => {
    const key = keyAtPoint(e.clientX, e.clientY);
    if (key) transport.seek(key);
  };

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
      {/* Pointer taps only: the keyboard moves the cursor with ← / →. */}
      <div ref={stage} className="sheet__stage" onClick={onTap} hidden={status.state === 'error'} data-testid="sheet-stage">
        <div ref={wash} className="sheet__wash" aria-hidden="true" hidden data-testid="sheet-wash" />
        <div ref={host} className="sheet__canvas" data-testid="sheet-canvas" />
        <div ref={cursor} className="sheet__cursor" aria-hidden="true" hidden data-testid="sheet-cursor" />
      </div>
    </div>
  );
}
