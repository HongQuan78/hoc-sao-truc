import { useRef } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { waitPractice } from '../../app/practice';
import { hrefs } from '../../app/router';
import { useSheetCursor, useSheetFeedback, useSheetGestures, useSheetLoop, useSheetView, type FeedbackStyler } from '../../app/sheet';
import { transport, useTransportStore } from '../../app/transport';
import type { NoteKey, Score } from '../../core/schemas';
import type { BarLoop } from '../../core/timing';
import { feedbackStyleOf } from '../../ui';
import { hasHint } from './has-hint';

/** Glyph and tone per note state, from the one mapping (AD-6). */
const styleOf: FeedbackStyler = (state, octaveDir) => feedbackStyleOf(state, octaveDir);

const setLoop = (loop: BarLoop) => transport.setLoop(loop);

/**
 * DESIGN.md → sheet-canvas: the staff on a raised card, labels as lyrics
 * under the melody, the jade (primary) play cursor and current-bar wash on top, and
 * in Chờ the feedback colouring, glyph badges and per-bar "Thử chậm hơn?"
 * chips. Tapping a note moves the cursor there (EXPERIENCE.md → Sheet canvas),
 * except a non-green recorded note: that opens its "Vì sao?" hint
 * (`onHint`) and the cursor stays (story 14). Story 22: dragging across bars
 * sets an A–B loop, drawn as a band with A / B handles; pinch or Ctrl+wheel
 * zooms the sheet.
 */
export function SheetCanvas({ score, onHint }: { score: Score; onHint?: (key: NoteKey) => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  const badges = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const handleA = useRef<HTMLButtonElement>(null);
  const handleB = useRef<HTMLButtonElement>(null);
  const { status, renderer, drawn } = useSheetView(score, host);
  const keyAtPoint = useSheetCursor(renderer, drawn, { stage, cursor, wash });
  const chips = useSheetFeedback(renderer, drawn, { stage, badges }, styleOf);
  const loop = useSheetLoop(renderer, drawn, { stage, band, handleA, handleB }, setLoop);
  const bars = useTransportStore((s) => s.bars);
  const loopRange = useTransportStore((s) => s.loop);
  const barLabel = (i: number | undefined) => (i === undefined ? '' : (bars[i]?.measureLabel ?? String(i + 1)));

  useSheetGestures(renderer, drawn, { stage, canvas: host }, {
    onTap: (x, y) => {
      const key = keyAtPoint(x, y);
      if (!key) return;
      if (onHint && hasHint(key)) onHint(key);
      else transport.seek(key);
    },
    onLoop: setLoop,
    onPreview: loop.preview,
  });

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
      {/* Pointer taps and drags only: the keyboard moves the cursor with ← / → and loops with A–B / L. */}
      <div ref={stage} className="sheet__stage" hidden={status.state === 'error'} data-testid="sheet-stage">
        <div ref={wash} className="sheet__wash" aria-hidden="true" hidden data-testid="sheet-wash" />
        <div ref={band} className="sheet__loop" aria-hidden="true" data-testid="sheet-loop-band" />
        <div ref={host} className="sheet__canvas" data-testid="sheet-canvas" />
        <div ref={badges} className="sheet__badges" aria-hidden="true" data-testid="sheet-badges" />
        <div ref={cursor} className="sheet__cursor" aria-hidden="true" hidden data-testid="sheet-cursor" />
        <button
          ref={handleA}
          type="button"
          className="sheet__handle sheet__handle--a"
          hidden
          aria-label={t('song.sheet.loopA', { bar: barLabel(loopRange?.startMeasure) })}
          data-testid="sheet-handle-a"
          {...loop.handleProps('a')}
        >
          {t('song.sheet.loopAShort')}
        </button>
        <button
          ref={handleB}
          type="button"
          className="sheet__handle sheet__handle--b"
          hidden
          aria-label={t('song.sheet.loopB', { bar: barLabel(loopRange?.endMeasure) })}
          data-testid="sheet-handle-b"
          {...loop.handleProps('b')}
        >
          {t('song.sheet.loopBShort')}
        </button>
        {chips.map((chip) => (
          <button
            key={chip.bar}
            type="button"
            className="choice sheet__chip"
            style={{ left: chip.left, top: chip.top }}
            aria-label={t('song.chip.slowerAria', { bar: chip.measureLabel })}
            onClick={(e) => {
              e.stopPropagation();
              waitPractice.slowerFromChip(chip.bar);
            }}
            data-testid="sheet-chip"
            data-bar={chip.bar}
          >
            {t('song.chip.slower')}
          </button>
        ))}
      </div>
    </div>
  );
}
