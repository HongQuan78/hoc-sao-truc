/**
 * One "Các ô nhịp hay sai" card in Results (story 30; DESIGN.md → Results
 * panel): a mini-staff thumbnail of the bar's notes with the missed and
 * off-pitch ones tinted, "Ô nhịp {n}" (+ "khó nhất" on the first), the miss
 * count, up to two detail lines (glyph + words + colour, never colour alone)
 * and "Luyện lại ô nhịp {n}". Without per-note results of this run (`detail`
 * false: the store already holds a later loop pass) only the count shows.
 */
import { useMemo } from 'react';
import { renderToken, useT, type TFunction } from '../../app/i18n';
import { barResults, usePracticeStore, waitPractice } from '../../app/practice';
import { useSettingsStore } from '../../app/stores/settings-store';
import { naming } from '../../core/music';
import type { NoteResult, NoteState } from '../../core/schemas';
import type { MissedBar } from '../../core/scoring';
import { FEEDBACK_STYLE, MiniStaff, OCTAVE_DOWN_GLYPH, type MiniStaffNote } from '../../ui';

/** At most this many detail lines per card. */
export const BAR_DETAIL_LIMIT = 2;

const isMiss = (s: NoteState) => s === 'wrong' || s === 'missed' || s === 'octave';
const signed = (cents: number) => (cents > 0 ? `+${cents}` : String(cents));

/** Thumbnail tint: misses and off-pitch notes only; right notes stay ink. */
function toneOf(r: NoteResult): MiniStaffNote['tone'] {
  return r.state === 'correct' ? undefined : FEEDBACK_STYLE[r.state].tone;
}

function detailOf(t: TFunction, r: NoteResult, name: (midi: number) => string): string {
  const target = name(r.expectedMidi);
  switch (r.state) {
    case 'offpitch':
      return t('song.results.detailOffpitch', { note: target, cents: signed(Math.round(r.centsFromTarget ?? 0)) });
    case 'octave':
      return t('song.results.detailOctave', { note: target });
    case 'wrong':
      if (r.measuredMidi !== null) return t('song.results.detailWrong', { played: name(Math.round(r.measuredMidi)), note: target });
      return t('song.results.detailMissed', { note: target });
    default:
      return t('song.results.detailMissed', { note: target });
  }
}

const glyphOf = (r: NoteResult) =>
  r.state === 'octave' && r.measuredMidi !== null && r.measuredMidi < r.expectedMidi ? OCTAVE_DOWN_GLYPH : FEEDBACK_STYLE[r.state].glyph;

export function ResultsBarCard({ bar, hardest, detail = true }: { bar: MissedBar; hardest: boolean; detail?: boolean }) {
  const t = useT();
  const results = usePracticeStore((s) => s.results);
  const noteKeys = usePracticeStore((s) => s.noteKeys);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const rows = useMemo(() => (detail ? barResults({ results, noteKeys }, bar) : []), [detail, results, noteKeys, bar]);
  const name = (midi: number) => renderToken(t, naming(midi, { ...namingSettings, fingeringNames: false }, null));
  // Misses first, then off-pitch notes; play order within each.
  const details = [...rows.filter((r) => isMiss(r.state)), ...rows.filter((r) => r.state === 'offpitch')].slice(0, BAR_DETAIL_LIMIT);
  const label = t('song.results.bar', { bar: bar.measureLabel });

  return (
    <li className="results-card" data-hardest={hardest || undefined} data-testid="results-bar">
      {rows.length > 0 && (
        <div className="results-card__thumb" data-testid="results-bar-thumb">
          <MiniStaff notes={rows.map((r) => ({ midi: r.expectedMidi, tone: toneOf(r) }))} label={t('song.results.thumbAria', { bar: bar.measureLabel })} />
        </div>
      )}
      <div className="results-card__text">
        <p className="results-card__title">
          <span>{label}</span>
          {hardest && <span className="results-card__tag">{t('song.results.hardestTag')}</span>}
        </p>
        <p className="results-card__count">{t('song.results.barMisses', { n: bar.misses, total: bar.notes })}</p>
        {details.length > 0 && (
          <ul className="results-card__details">
            {details.map((r) => (
              <li key={r.noteKey} className={`results-card__detail results-card__detail--${FEEDBACK_STYLE[r.state].tone}`} data-testid="results-bar-detail">
                <span className="results-card__glyph" aria-hidden="true">
                  {glyphOf(r)}
                </span>
                <span>{detailOf(t, r, name)}</span>
              </li>
            ))}
          </ul>
        )}
        <button type="button" className="button button--secondary results-card__drill" onClick={() => waitPractice.drillBar(bar)}>
          {t('song.results.drill', { bar: bar.measureLabel })}
        </button>
      </div>
    </li>
  );
}
