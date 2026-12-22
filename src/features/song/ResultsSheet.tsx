/**
 * Results (CAP-10; DESIGN.md → Results panel, story 30): a 1080px bottom
 * sheet that rises over Song when listening ends, the score still visible
 * above it. Header "Kết quả" with the run's tags (mode, tempo, scope); three
 * columns:
 *
 * 1. the score ring split into feedback colours, the verdict, three stat rows
 *    (Đúng nốt, Đúng nhịp, Độ lệch TB), the glyph + word legend (AD-6), the
 *    "Học thêm: Đếm phách" link (story 14) and the latency hint (story 17);
 * 2. "Các ô nhịp hay sai": one card per most-missed bar, each with
 *    "Luyện lại ô nhịp {n}";
 * 3. this song's history, the run just finished marked "Lần này".
 *
 * The footer says the run was saved (or shows the save error; for a guest, that
 * it was not, with the way to sign up) and holds
 * "Chơi lại cả bài" and the primary: "Luyện lại ô khó" (the hardest bar), or
 * "Chơi lại cả bài" after a clean run. Esc / ✕ closes it, keeps the
 * colouring and puts focus back on the sheet. Below 1024px the columns stack.
 */
import { ErrorNotice } from '../../app/error-boundary';
import { useT, type TFunction } from '../../app/i18n';
import { bundledHints } from '../../app/content/hints';
import { usePracticeStore, waitPractice, type RunSnapshot, type RunSummary } from '../../app/practice';
import { sectionLabels } from '../../app/practice/history';
import { latencyCalibration } from '../../app/practice/latency-calibration';
import { hrefs } from '../../app/router';
import { useTransportStore } from '../../app/transport';
import { onTimeTopic } from '../../core/hints';
import { tempoBpm } from '../../core/timing';
import type { NoteState } from '../../core/schemas';
import type { RunMetrics } from '../../core/scoring';
import { Dialog, FEEDBACK_STYLE, NoteBadge, type FeedbackTone } from '../../ui';
import { PracticeHistory } from './PracticeHistory';
import { ResultsBarCard } from './ResultsBarCard';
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

type Bars = readonly { measureIndex: number; measureLabel: string }[];

/** "Hiệu chỉnh" (story 17): Results close and Settings opens with the Độ trễ panel open. */
function calibrate(): void {
  latencyCalibration.requestOpen();
  waitPractice.closeResults();
  window.location.hash = hrefs.settings();
}

/** "Đăng ký để lưu bài và lần luyện": Results close and Sign up opens. */
function signUp(): void {
  waitPractice.closeResults();
  window.location.hash = hrefs.signup();
}

/** Closing Results puts focus back on the sheet (the `main` landmark). */
const sheetMain = () => document.getElementById('main');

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
        {best && <circle className="results-ring__rim" cx="64" cy="64" r="63" />}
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
        <text className="results-ring__value" x="64" y="58" textAnchor="middle" dominantBaseline="central">
          {t('song.results.ringValue', { pct })}
        </text>
        <text className="results-ring__caption" x="64" y="82" textAnchor="middle" dominantBaseline="central">
          {t('song.results.ringCaption')}
        </text>
      </svg>
    </div>
  );
}

/** "Cả bài · ô 1–8", or the looped section "Ô a–b" / "Ô a". */
function scopeText(t: TFunction, summary: RunSummary, bars: Bars): string {
  if (summary.abSection) {
    const { a, b } = sectionLabels(summary.abSection, bars);
    return summary.abSection.fromMeasure === summary.abSection.toMeasure ? t('song.history.sectionOne', { a }) : t('song.history.section', { a, b });
  }
  if (bars.length === 0) return t('song.history.full');
  return t('song.results.scopeFull', { a: bars[0].measureLabel, b: bars[bars.length - 1].measureLabel });
}

function ResultsTags({ summary, snapshot, bpm }: { summary: RunSummary; snapshot: RunSnapshot | null; bpm?: number }) {
  const t = useT();
  const bars = useTransportStore((s) => s.bars);
  const tempoPct = snapshot?.tempoPct ?? null;
  return (
    <>
      <ul className="tags" aria-label={t('song.results.tags')} data-testid="results-tags">
        <li className="tag">{t(`song.mode.${summary.mode}`)}</li>
        {/* Tempo shows as BPM only (story 36): without the song's base tempo there is no tag. */}
        {tempoPct !== null && bpm !== undefined && <li className="tag">{t('song.results.tempoTag', { bpm: Math.round(tempoBpm(bpm, tempoPct)) })}</li>}
        <li className="tag" data-testid="results-scope">
          {scopeText(t, summary, bars)}
        </li>
      </ul>
      <span className="kbd-hint results__esc">
        <kbd className="kbd">{t('song.kbd.esc')}</kbd>
        {t('song.results.escHint')}
      </span>
    </>
  );
}

/** One stat row: label and caption on the left, the value on the right. */
function Stat({ label, value, caption, testId }: { label: string; value: string; caption?: string; testId: string }) {
  return (
    <div className="results__stat">
      <dt className="results__stat-label">{label}</dt>
      <dd className="results__stat-value" data-testid={testId}>
        {value}
      </dd>
      {caption && <dd className="results__stat-caption">{caption}</dd>}
    </div>
  );
}

function Summary({ summary, snapshot }: { summary: RunSummary; snapshot: RunSnapshot | null }) {
  const t = useT();
  const hints = bundledHints();
  const topic = summary.mode === 'tempo' && hints ? onTimeTopic(summary.metrics.pctOnTime, hints) : null;
  const learnMore = useLearnMore(topic);
  const { metrics, bars, verdict } = summary;
  const best = verdict?.kind === 'best';
  const pct = Math.round(metrics.pctCorrect);
  const right = metrics.counts.correct + metrics.counts.offpitch;
  const hardest = bars[0] ?? null;
  const verdictText = [t('song.results.summary', { right, total: metrics.total }), hardest ? t('song.results.hardest', { bar: hardest.measureLabel }) : null]
    .filter(Boolean)
    .join(' ');
  const onTimeMs = summary.mode === 'tempo' && snapshot?.mode === 'tempo' ? Math.round(snapshot.scoring.onTimeMs(snapshot.tempoPct)) : null;

  return (
    <section className="results__col results__col--summary" aria-labelledby="results-summary-h">
      <h3 id="results-summary-h" className="visually-hidden">
        {t('song.results.metrics')}
      </h3>
      <div className="results__head">
        <ScoreRing metrics={metrics} best={best} />
        <div className="results__verdict">
          {best && (
            <span className="results__best-badge" data-testid="results-best-badge">
              {t('song.results.bestBadge')}
            </span>
          )}
          <p className="results__verdict-text" data-testid="results-summary">
            {verdictText}
          </p>
          {verdict?.kind === 'first' && (
            <p className="results__verdict-note" data-testid="results-verdict">
              {t('song.results.first')}
            </p>
          )}
          {best && (
            <p className="results__verdict-note results__best" data-testid="results-verdict">
              {t('song.results.best')}
            </p>
          )}
        </div>
      </div>

      <dl className="results__stats" aria-label={t('song.results.metrics')}>
        <Stat
          label={t('song.results.pctCorrect')}
          value={t('song.results.pctValue', { pct })}
          caption={t('song.results.pctCaption', { right, total: metrics.total })}
          testId="results-pct"
        />
        <Stat
          label={t('song.results.onTime')}
          value={metrics.pctOnTime === null ? t('song.results.none') : t('song.results.pctValue', { pct: Math.round(metrics.pctOnTime) })}
          caption={summary.mode === 'wait' ? t('song.results.onTimeWait') : onTimeMs === null ? undefined : t('song.results.onTimeCaption', { ms: onTimeMs })}
          testId="results-ontime"
        />
        <Stat
          label={t('song.results.meanCents')}
          value={metrics.meanCents === null ? t('song.results.none') : t('song.results.centsValue', { cents: Math.round(metrics.meanCents) })}
          caption={t('song.results.meanCentsCaption')}
          testId="results-cents"
        />
      </dl>

      <ul className="results__legend" aria-label={t('song.results.legend')}>
        {LEGEND_STATES.filter((s) => metrics.counts[s] > 0).map((s) => (
          <li key={s}>
            <NoteBadge kind={s} word={t(FEEDBACK_STYLE[s].wordKey)} detail={String(metrics.counts[s])} />
          </li>
        ))}
      </ul>

      {learnMore && (
        <a className="button button--link results__learn" href={hrefs.lesson(learnMore.slug)} data-testid="results-learn">
          {t('song.results.learnMore', { lesson: t(learnMore.titleKey) })}
        </a>
      )}

      {summary.latencyHint && (
        <div className="results__latency" data-testid="results-latency-hint">
          <p>{t('song.results.latencyHint')}</p>
          <button type="button" className="button button--secondary" onClick={calibrate} data-testid="results-latency-calibrate">
            {t('song.results.latencyHintAction')}
          </button>
        </div>
      )}
    </section>
  );
}

function Footer({ summary }: { summary: RunSummary }) {
  const t = useT();
  const hardest = summary.bars[0] ?? null;
  const replay = (primary: boolean) => (
    <button
      type="button"
      className={primary ? 'button button--primary' : 'button button--secondary'}
      onClick={() => waitPractice.replayAll()}
      data-testid="results-replay"
    >
      {t('song.results.replay')}
    </button>
  );
  return (
    <div className="results__footer">
      <div className="results__save">
        {summary.saveError ? (
          <ErrorNotice error={summary.saveError} />
        ) : summary.notSaved === 'guest' ? (
          <p className="results__saved" data-testid="results-not-saved">
            {t('song.results.notSaved')}{' '}
            <button type="button" className="auth-link" onClick={signUp} data-testid="results-sign-up">
              {t('song.results.signUpToSave')}
            </button>
          </p>
        ) : (
          summary.verdict !== null && (
            <p className="results__saved" data-testid="results-saved">
              {t('song.results.saved')}
            </p>
          )
        )}
      </div>
      <div className="results__actions">
        {hardest ? (
          <>
            {replay(false)}
            <button type="button" className="button button--primary" onClick={() => waitPractice.drillBar(hardest)} data-testid="results-drill-hardest">
              {t('song.results.drillHardest', { bar: hardest.measureLabel })}
            </button>
          </>
        ) : (
          replay(true)
        )}
      </div>
    </div>
  );
}

export function ResultsSheet({ bpm }: { bpm?: number }) {
  const t = useT();
  const open = usePracticeStore((s) => s.sheetOpen);
  const summary = usePracticeStore((s) => s.summary);
  // After a loop pass the store already holds the next pass (results, snapshot), so only the
  // summary's own run may read them; otherwise cards show counts only and no snapshot is used.
  const sameRun = usePracticeStore((s) => s.runId === s.summary?.runId);
  const storeSnapshot = usePracticeStore((s) => s.snapshot);
  const scoreId = useTransportStore((s) => s.scoreId);
  if (!open || !summary) return null;
  const { bars } = summary;
  const snapshot = sameRun ? storeSnapshot : null;

  return (
    <Dialog
      title={t('song.results.title')}
      closeLabel={t('song.results.close')}
      onClose={() => waitPractice.closeResults()}
      returnFocus={sheetMain}
      variant="sheet"
      className="results-sheet"
      meta={<ResultsTags summary={summary} snapshot={snapshot} bpm={bpm} />}
      footer={<Footer summary={summary} />}
      testId="results-sheet"
    >
      <div className="results">
        <Summary summary={summary} snapshot={snapshot} />

        <section className="results__col" aria-labelledby="results-bars">
          <h3 id="results-bars" className="results__col-title">
            {t('song.results.bars')}
          </h3>
          {bars.length === 0 ? (
            <p className="results__clean" data-testid="results-clean">
              {t('song.results.clean')}
            </p>
          ) : (
            <>
              <ul className="results__cards">
                {bars.map((b, i) => (
                  <ResultsBarCard key={b.bar} bar={b} hardest={i === 0} detail={sameRun} />
                ))}
              </ul>
              <p className="results__note">{t('song.results.drillNote')}</p>
            </>
          )}
        </section>

        <section className="results__col results__col--history" aria-labelledby="results-history-h">
          <h3 id="results-history-h" className="results__col-title">
            {t('song.history.title')}
          </h3>
          {scoreId && <PracticeHistory key={`results-history:${scoreId}`} scoreId={scoreId} currentRunId={summary.runId} variant="compact" testId="results-history" />}
        </section>
      </div>
    </Dialog>
  );
}
