import { memo, useRef, type CSSProperties } from 'react';
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { waitPractice } from '../../app/practice';
import { hrefs } from '../../app/router';
import {
  useSheetCursor,
  useSheetDiagrams,
  useSheetFeedback,
  useSheetGestures,
  useSheetLoop,
  useSheetView,
  type DiagramPlacement,
  type FeedbackStyler,
} from '../../app/sheet';
import { transport, useTransportStore } from '../../app/transport';
import type { NoteKey, Score } from '../../core/schemas';
import type { BarLoop } from '../../core/timing';
import { FEEDBACK_SHAPE, feedbackStyleOf, FingeringDiagram, useDelayedVisibility } from '../../ui';
import { hasHint } from './has-hint';
import { SheetSkeleton } from './SheetSkeleton';

/** Glyph, tone, word and shape per note state, from the one mapping (AD-6). */
const styleOf: FeedbackStyler = (state, octaveDir) => {
  const style = feedbackStyleOf(state, octaveDir);
  return { ...style, shape: FEEDBACK_SHAPE[style.tone] };
};

const setLoop = (loop: BarLoop) => transport.setLoop(loop);

/** The current note's drawn key (`measureIndex:beatInMeasure`), or null. */
const currentDrawnKey = (key: NoteKey | null) => (key ? key.split(':').slice(0, 2).join(':') : null);

/** One inline diagram; only the two whose `current` flips re-render as the cursor moves. */
const SheetDiagram = memo(function SheetDiagram({ placement, space, current }: { placement: DiagramPlacement; space: number; current: boolean }) {
  return (
    <div className="sheet-diagram" style={{ left: placement.left, top: placement.top }} data-key={placement.key} data-current={current || undefined}>
      <FingeringDiagram variant="sheet" holes={placement.holes} label={placement.label} space={space} current={current} />
    </div>
  );
});

/** The drawn fingering diagrams under the labels; follows the cursor on its own (the sheet doesn't re-render). */
function SheetDiagramLayer({ placements, space }: { placements: readonly DiagramPlacement[]; space: number }) {
  const current = useTransportStore((s) => currentDrawnKey(s.currentNoteKey));
  return (
    <div className="sheet__diagrams" aria-hidden="true" data-testid="sheet-diagrams">
      {placements.map((p) => (
        <SheetDiagram key={p.key} placement={p} space={space} current={p.key === current} />
      ))}
    </div>
  );
}

/**
 * DESIGN.md → Sheet engraving standard: the staff on the sheet paper, one
 * label row and the drawn bamboo diagram under each note, the jade (primary)
 * play cursor with its note wash confined to the staff band, the A–B loop
 * region with A / B flags, and in Chờ the feedback marks (shape, colour and
 * caption word) and the "Thử chậm hơn?" chips. Tapping a note moves the
 * cursor there (EXPERIENCE.md → Sheet canvas), except a non-green recorded
 * note: that opens its "Vì sao?" hint (`onHint`) and the cursor stays
 * (story 14). Story 22: dragging across bars sets an A–B loop; its flags are
 * the handles; pinch or Ctrl+wheel zooms the sheet.
 */
export function SheetCanvas({ score, onHint }: { score: Score; onHint?: (key: NoteKey, anchor?: Element | null) => void }) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const cursor = useRef<HTMLDivElement>(null);
  const wash = useRef<HTMLDivElement>(null);
  const badges = useRef<HTMLDivElement>(null);
  const band = useRef<HTMLDivElement>(null);
  const handleA = useRef<HTMLButtonElement>(null);
  const handleB = useRef<HTMLButtonElement>(null);
  const { status, renderer, drawn, labels } = useSheetView(score, host);
  // EXPERIENCE.md → Loading: shown after 150 ms, then held for at least 300 ms.
  const skeleton = useDelayedVisibility(status.state === 'loading');
  const nameLine = labels?.nameLine ?? null;
  const keyAtPoint = useSheetCursor(renderer, drawn, { stage, cursor, wash }, { nameLine });
  const diagrams = useSheetDiagrams(renderer, drawn, labels, { stage });
  const feedback = useSheetFeedback(renderer, drawn, { stage, badges }, styleOf, { nameLine });
  const loop = useSheetLoop(renderer, drawn, { stage, band, handleA, handleB }, setLoop);
  const bars = useTransportStore((s) => s.bars);
  const loopRange = useTransportStore((s) => s.loop);
  const barLabel = (i: number | undefined) => (i === undefined ? '' : (bars[i]?.measureLabel ?? String(i + 1)));

  useSheetGestures(renderer, drawn, { stage, canvas: host }, {
    onTap: (x, y) => {
      const key = keyAtPoint(x, y);
      if (!key) return;
      // The popover points at the tapped note (story 30).
      if (onHint && hasHint(key)) onHint(key, renderer?.elementFor(key) ?? null);
      else transport.seek(key);
    },
    onLoop: setLoop,
    onPreview: loop.preview,
  });

  return (
    <div
      className="sheet"
      role="group"
      aria-label={t('song.sheet.aria', { title: score.title })}
      aria-busy={status.state === 'loading' || undefined}
      data-state={status.state}
    >
      {/* Over the stage, which keeps its width while OSMD lays the sheet out underneath. */}
      {skeleton && <SheetSkeleton />}
      {status.state === 'error' && (
        <div className="stack sheet__status">
          <ErrorNotice error={status.error} />
          <a className="button button--secondary" href={hrefs.library()}>
            {t('song.backToLibrary')}
          </a>
        </div>
      )}
      {/* Pointer taps and drags only: the keyboard moves the cursor with ← / → and loops with A–B / L. */}
      <div
        ref={stage}
        className="sheet__stage"
        hidden={status.state === 'error'}
        data-testid="sheet-stage"
        style={{ '--sheet-sp': `${diagrams.space}px` } as CSSProperties}
      >
        <div ref={wash} className="sheet__wash" aria-hidden="true" hidden data-testid="sheet-wash" />
        <div ref={band} className="sheet__loop" aria-hidden="true" data-testid="sheet-loop-band" />
        <div ref={host} className="sheet__canvas" data-testid="sheet-canvas" />
        <SheetDiagramLayer placements={diagrams.placements} space={diagrams.space} />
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
        {feedback.chips.map((chip) => (
          <button
            key={chip.bar}
            type="button"
            className="choice sheet__chip"
            style={{ left: chip.left, top: chip.top }}
            aria-label={t('song.chip.slowerAria', { bar: chip.measureLabel })}
            onClick={(e) => {
              e.stopPropagation();
              waitPractice.slowerFromChip(chip.bar);
              feedback.dismissChip(chip.measureIndex);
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
