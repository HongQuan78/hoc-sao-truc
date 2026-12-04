/**
 * Results (CAP-10, EXPERIENCE.md → Results sheet): slides up over Song when
 * listening ends. A score ring split into feedback colours with a glyph +
 * word legend (AD-6), three metrics, the most-missed bars with "Luyện lại ô
 * nhịp {n}", and "Chơi lại cả bài". Esc / ✕ closes it and keeps the colouring.
 * A Theo nhịp run shows its % on time ("—" when no onset was detected),
 * with "Học thêm: Đếm phách" under it when that is low (story 14, hints.json).
 */
import { ErrorNotice } from '../../app/error-boundary';
import { useT } from '../../app/i18n';
import { bundledHints } from '../../app/content/hints';
import { usePracticeStore, waitPractice } from '../../app/practice';
import { latencyCalibration } from '../../app/practice/latency-calibration';
import { hrefs } from '../../app/router';
import { onTimeTopic } from '../../core/hints';
import type { NoteState } from '../../core/schemas';
import type { RunMetrics } from '../../core/scoring';
import { Dialog, FEEDBACK_STYLE, NoteBadge, type FeedbackTone } from '../../ui';
import { useLearnMore } from './use-learn-more';

const RING_R = 52;
const RING_C = 2 * Math.PI * RING_R;
/** Ring order, and the legend's. Wrong and missed share one style. */
const RING_TONES: { tone: FeedbackTone; states: NoteState[] }[] = [
  { tone: 'correct', states: ['correct'] },
  { tone: 'offpitch', states: ['offpitch'] },
  { tone: 'octave', states: ['octave'] },
  { tone: 'wrong', states: ['wrong', 'missed'] },
];
const LEGEND_STATES: NoteState[] = ['correct', 'offpitch', 'octave', 'wrong', 'missed'];

/** "Hiệu chỉnh" (story 17): Results close and Settings opens with the Độ trễ panel open. */
function calibrate(): void {
  latencyCalibration.requestOpen();
  waitPractice.closeResults();
  window.location.hash = hrefs.settings();
}

function ScoreRing({ metrics, best }: { metrics: RunMetrics; best: boolean }) {
  const t = useT();
  const pct = Math.round(metrics.pctCorrect);
  const total = Math.max(1, metrics.total);
  let offset = 0;
  const segments = RING_TONES.map(({ tone, states }) => {
    const n = states.reduce((sum, s) => sum + metrics.counts[s], 0);
    const len = (n / total) * RING_C;
    const seg = { tone, len, offset };
    offset += len;
    return seg;
  }).filter((s) => s.len > 0);
  return (
    <div className="results-ring" data-best={best} data-testid="results-ring">
      <svg viewBox="0 0 128 128" role="img" aria-label={t('song.results.ringAria', { pct })}>
        {best && <circle className="results-ring__rim" cx="64" cy="64" r="62" />}
        <circle className="results-ring__track" cx="64" cy="64" r={RING_R} />
        {segments.map((s) => (
          <circle
            key={s.tone}
            className={`results-ring__seg results-ring__seg--${s.tone}`}
            cx="64"
            cy="64"
            r={RING_R}
            strokeDasharray={`${s.len} ${RING_C - s.len}`}
            strokeDashoffset={-s.offset}
            transform="rotate(-90 64 64)"
          />
        ))}
        <text className="results-ring__value" x="64" y="64" textAnchor="middle" dominantBaseline="central">
          {t('song.results.ringValue', { pct })}
        </text>
      </svg>
    </div>
  );
}

export function ResultsSheet() {
  const t = useT();
  const open = usePracticeStore((s) => s.sheetOpen);
  const summary = usePracticeStore((s) => s.summary);
  const hints = bundledHints();
  const topic = open && summary?.mode === 'tempo' && hints ? onTimeTopic(summary.metrics.pctOnTime, hints) : null;
  const learnMore = useLearnMore(topic);
  if (!open || !summary) return null;
  const { metrics, bars, verdict, saveError } = summary;
  const best = verdict?.kind === 'best';
  const pct = Math.round(metrics.pctCorrect);

  return (
    <Dialog
      title={t('song.results.title')}
      closeLabel={t('song.results.close')}
      onClose={() => waitPractice.closeResults()}
      variant="sheet"
      testId="results-sheet"
    >
      <div className="results__top">
        <ScoreRing metrics={metrics} best={best} />
        <div className="stack">
          {verdict?.kind === 'first' && (
            <p className="type-body-lg" data-testid="results-verdict">
              {t('song.results.first')}
            </p>
          )}
          {best && (
            <p className="type-title results__best" data-testid="results-verdict">
              {t('song.results.best')}
            </p>
          )}
          <ul className="results__legend" aria-label={t('song.results.legend')}>
            {LEGEND_STATES.filter((s) => metrics.counts[s] > 0).map((s) => (
              <li key={s}>
                <NoteBadge kind={s} word={t(FEEDBACK_STYLE[s].wordKey)} detail={String(metrics.counts[s])} />
              </li>
            ))}
          </ul>
        </div>
      </div>

      <dl className="results__metrics" aria-label={t('song.results.metrics')}>
        <div className="results__metric">
          <dt className="type-caption muted">{t('song.results.pctCorrect')}</dt>
          <dd className="type-headline-md" data-testid="results-pct">
            {t('song.results.pctValue', { pct })}
          </dd>
        </div>
        <div className="results__metric">
          <dt className="type-caption muted">{t('song.results.meanCents')}</dt>
          <dd className="type-headline-md" data-testid="results-cents">
            {metrics.meanCents === null ? t('song.results.none') : t('song.results.centsValue', { cents: Math.round(metrics.meanCents) })}
          </dd>
        </div>
        <div className="results__metric">
          <dt className="type-caption muted">{t('song.results.onTime')}</dt>
          <dd className="type-headline-md" data-testid="results-ontime">
            {metrics.pctOnTime === null ? t('song.results.none') : t('song.results.pctValue', { pct: Math.round(metrics.pctOnTime) })}
          </dd>
          {summary.mode === 'wait' && <dd className="type-caption muted">{t('song.results.onTimeWait')}</dd>}
          {learnMore && (
            <dd>
              <a className="type-body-md" href={hrefs.lesson(learnMore.slug)} data-testid="results-learn">
                {t('song.results.learnMore', { lesson: t(learnMore.titleKey) })}
              </a>
            </dd>
          )}
        </div>
      </dl>

      {summary.latencyHint && (
        <div className="row" data-testid="results-latency-hint">
          <p className="type-body-md">{t('song.results.latencyHint')}</p>
          <button type="button" className="button button--secondary" onClick={calibrate} data-testid="results-latency-calibrate">
            {t('song.results.latencyHintAction')}
          </button>
        </div>
      )}

      <section className="stack" aria-labelledby="results-bars">
        <h3 id="results-bars" className="type-title">
          {t('song.results.bars')}
        </h3>
        {bars.length === 0 ? (
          <p className="type-body-md muted" data-testid="results-clean">
            {t('song.results.clean')}
          </p>
        ) : (
          <ul className="results__bars">
            {bars.map((b) => (
              <li key={b.bar} className="results__bar" data-testid="results-bar">
                <span className="stack results__bar-text">
                  <span className="type-body-lg">{t('song.results.bar', { bar: b.measureLabel })}</span>
                  <span className="type-caption muted">{t('song.results.barMisses', { n: b.misses, total: b.notes })}</span>
                </span>
                <button type="button" className="button button--primary" onClick={() => waitPractice.drillBar(b)}>
                  {t('song.results.drill', { bar: b.measureLabel })}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {saveError && <ErrorNotice error={saveError} />}

      <div className="row results__actions">
        <button type="button" className="button button--secondary" onClick={() => waitPractice.replayAll()} data-testid="results-replay">
          {t('song.results.replay')}
        </button>
      </div>
    </Dialog>
  );
}
