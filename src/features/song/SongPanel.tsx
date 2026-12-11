/**
 * The Song's right panel (DESIGN.md → Right panel; EXPERIENCE.md → Right
 * panel): a `complementary` landmark with three tabs — Hiển thị (note names,
 * fingering switches, sheet size), Thông tin (origin, key, time signature,
 * tempo, source with the MIDI "Thử nghiệm" note, and the range check against
 * the active flute) and Lần luyện (the history) — and the one callout slot at
 * the bottom. At 1024–1279px it is a drawer opened from the sub-header.
 */
import { forwardRef, useEffect, useMemo, useState } from 'react';
import { keyLabel, renderToken, useT, type TFunction } from '../../app/i18n';
import { useLibraryStore } from '../../app/stores/library-store';
import { useSettingsStore } from '../../app/stores/settings-store';
import { checkRange, naming, rangeOf } from '../../core/music';
import type { ExpectedNote, Score } from '../../core/schemas';
import { Skeleton, Tabs } from '../../ui';
import { PanelCallout } from './ListeningCallout';
import { NamingControls } from './NamingControls';
import { PracticeHistory } from './PracticeHistory';
import { songMetaOf, useActiveChart } from './song-meta';

type Tab = 'display' | 'info' | 'history';

/** The song's notes (at its transpose), loaded once per song; null until then. */
function useSongNotes(score: Score): ExpectedNote[] | null {
  const [loaded, setLoaded] = useState<{ id: string; notes: ExpectedNote[] } | null>(null);
  useEffect(() => {
    let live = true;
    void useLibraryStore
      .getState()
      .expectedNotes(score.id)
      .then((r) => {
        if (live) setLoaded({ id: score.id, notes: r.ok ? r.value : [] });
      });
    return () => {
      live = false;
    };
  }, [score.id, score.transpose]);
  return loaded?.id === score.id ? loaded.notes : null;
}

function Range({ t, score }: { t: TFunction; score: Score }) {
  const notes = useSongNotes(score);
  const namingSettings = useSettingsStore((s) => s.settings.naming);
  const chart = useActiveChart();
  const range = useMemo(() => (chart ? rangeOf(chart) : null), [chart]);
  if (!notes) return <Skeleton width="120px" height="14px" />;
  if (notes.length === 0) return <>{t('song.results.none')}</>;
  const midis = notes.map((n) => n.midi);
  const name = (midi: number) => renderToken(t, naming(midi, { ...namingSettings, fingeringNames: false }, null));
  const check = range ? checkRange(notes, range) : null;
  const lines = check
    ? [check.low > 0 ? t('import.range.low', { n: check.low }) : null, check.high > 0 ? t('import.range.high', { n: check.high }) : null].filter(
        (x): x is string => x !== null,
      )
    : [];
  return (
    <>
      <span data-testid="info-range">{t('import.rangeValue', { low: name(Math.min(...midis)), high: name(Math.max(...midis)) })}</span>
      {check && (
        <span className="info-list__help" data-testid="info-range-check">
          {lines.length > 0 ? lines.join(' ') : t('import.range.ok')}
        </span>
      )}
    </>
  );
}

function SongInfo({ score }: { score: Score }) {
  const t = useT();
  const starters = useLibraryStore((s) => s.starters);
  const meta = songMetaOf(score, starters);
  const source = meta.starter ? 'song.info.source.starter' : meta.midi ? 'song.info.source.midi' : 'song.info.source.musicxml';
  return (
    <dl className="info-list" data-testid="song-info">
      <div className="info-list__item">
        <dt>{t('song.info.origin')}</dt>
        <dd>{t(meta.originKey)}</dd>
      </div>
      <div className="info-list__item">
        <dt>{t('import.summary.key')}</dt>
        <dd>{keyLabel(t, score.keyFifths)}</dd>
      </div>
      <div className="info-list__item">
        <dt>{t('import.summary.time')}</dt>
        <dd>{t('import.timeValue', { beats: score.timeSignature.beats, beatType: score.timeSignature.beatType })}</dd>
      </div>
      <div className="info-list__item">
        <dt>{t('import.summary.tempo')}</dt>
        <dd>{t('import.tempoValue', { bpm: Math.round(score.originalTempoBpm) })}</dd>
      </div>
      <div className="info-list__item">
        <dt>{t('song.info.source')}</dt>
        <dd>
          {t(source)}
          {meta.midi && (
            <>
              <span className="tag tag--level">{t('library.experimental')}</span>
              <span className="info-list__help">{t('library.midiWarning')}</span>
            </>
          )}
        </dd>
      </div>
      <div className="info-list__item">
        <dt>{t('song.info.range')}</dt>
        <dd>
          <Range t={t} score={score} />
        </dd>
      </div>
    </dl>
  );
}

export type SongPanelProps = {
  score: Score;
  id: string;
  /** The drawer state (only matters at 1024–1279px, where the panel is a drawer). */
  open: boolean;
};

export const SongPanel = forwardRef<HTMLElement, SongPanelProps>(function SongPanel({ score, id, open }, ref) {
  const t = useT();
  const [tab, setTab] = useState<Tab>('display');
  return (
    <aside ref={ref} id={id} className="song-panel" aria-label={t('song.panel.aria')} data-open={open || undefined} data-testid="song-panel">
      <Tabs<Tab>
        label={t('song.panel.tabsAria')}
        className="song-panel__tabs"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'display', label: t('song.panel.tab.display'), content: <NamingControls /> },
          { value: 'info', label: t('song.panel.tab.info'), content: <SongInfo score={score} /> },
          { value: 'history', label: t('song.history.title'), content: <PracticeHistory key={`history:${score.id}`} scoreId={score.id} /> },
        ]}
      />
      <PanelCallout />
    </aside>
  );
});
