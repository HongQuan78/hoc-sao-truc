/**
 * The Song sub-header (DESIGN.md → Sub-header): the bordered back button, the
 * crumbs ("Bài nhạc / Bài mẫu" or "Bài nhạc / Bài của bạn"), the title, the
 * score's title block as read-only tags (origin, key, time signature, "♩ 96",
 * difficulty), and on the right the position readout, the fine-pointer
 * shortcut hint and, at 1024–1279px, the "Bảng" toggle of the panel drawer.
 */
import { keyLabel, useT, type TFunction } from '../../app/i18n';
import { hrefs } from '../../app/router';
import { useLibraryStore } from '../../app/stores/library-store';
import { transport, useTransportStore, type TransportState } from '../../app/transport';
import type { Score } from '../../core/schemas';
import { Skeleton, SubHeader } from '../../ui';
import { barOf, lastBarLabel, LEVEL_KEY, songMetaOf } from './song-meta';

/**
 * Where playback is (key-song-practice mock): "Ô 3 / 8", "Ô 3 / 8 · lượt
 * lặp 2" while a loop runs, "Ô 3 / 8 · chờ nốt 3" while Chờ listens, and
 * "Đếm vào" during a count-in; null until the song is loaded.
 */
export function readoutOf(t: TFunction, s: TransportState): string | null {
  const bar = barOf(s.bars, s.positionBeat);
  if (!bar) return null;
  if (s.countingIn) return t('song.readout.countIn');
  const params = { bar: bar.measureLabel, total: lastBarLabel(s.bars) };
  const note = s.mode === 'wait' && s.playing ? transport.currentNoteInBar() : null;
  if (note !== null) return t('song.readout.wait', { ...params, note });
  if (s.loop && (s.playing || s.paused) && s.loopPass > 0) return t('song.readout.loop', { ...params, pass: s.loopPass });
  return t('song.readout.bar', params);
}

/** The readout, re-rendering only when its text changes (the position moves every frame). */
export function usePositionReadout(t: TFunction): string | null {
  return useTransportStore((s) => readoutOf(t, s));
}

function Readout() {
  const t = useT();
  const text = usePositionReadout(t);
  if (!text) return null;
  return (
    <span className="readout" data-testid="position-readout">
      <span className="readout__dot" aria-hidden="true" />
      {text}
    </span>
  );
}

function Tags({ score }: { score: Score }) {
  const t = useT();
  const starters = useLibraryStore((s) => s.starters);
  const meta = songMetaOf(score, starters);
  return (
    <ul className="tags" aria-label={t('song.tags.aria')} data-testid="song-tags">
      <li className="tag">{t(meta.originKey)}</li>
      <li className="tag">{keyLabel(t, score.keyFifths)}</li>
      <li className="tag">{t('import.timeValue', { beats: score.timeSignature.beats, beatType: score.timeSignature.beatType })}</li>
      <li className="tag">{t('library.tempo', { bpm: Math.round(score.originalTempoBpm) })}</li>
      {meta.starter && (
        <li className="tag tag--level" data-level={meta.starter.difficulty}>
          {t(LEVEL_KEY[meta.starter.difficulty])}
        </li>
      )}
      {meta.midi && <li className="tag tag--level">{t('library.experimental')}</li>}
    </ul>
  );
}

export type SongSubHeaderProps = {
  /** The song; null while the library loads (skeleton title and tags). */
  score: Score | null;
  /** The panel drawer (1024–1279px): its id, whether it is open, and the toggle. */
  panel?: { id: string; open: boolean; onToggle: () => void };
};

export function SongSubHeader({ score, panel }: SongSubHeaderProps) {
  const t = useT();
  const starters = useLibraryStore((s) => s.starters);
  const back = { href: hrefs.library(), label: t('nav.back') };
  if (!score) {
    return (
      <SubHeader
        back={back}
        title={
          <>
            <span className="visually-hidden">{t('song.loadingTitle')}</span>
            <Skeleton width="180px" height="22px" />
          </>
        }
        tags={
          <span className="sub-header__tags-skeleton" aria-hidden="true">
            {[96, 88, 44, 52, 40].map((w, i) => (
              <Skeleton key={i} width={`${w}px`} height="26px" radius="7px" />
            ))}
          </span>
        }
      />
    );
  }
  const mine = !songMetaOf(score, starters).starter;
  return (
    <SubHeader
      back={back}
      crumbs={t(mine ? 'song.crumbs.mine' : 'song.crumbs.starter')}
      title={score.title}
      tags={<Tags score={score} />}
      actions={
        <>
          <Readout />
          <span className="kbd-hint">
            <kbd className="kbd">{t('song.kbd.space')}</kbd>
            {t('song.kbd.playPause')}
          </span>
          {panel && (
            <button
              type="button"
              className="button button--secondary song-panel-toggle"
              aria-expanded={panel.open}
              aria-controls={panel.id}
              onClick={panel.onToggle}
              data-testid="panel-toggle"
            >
              {t('song.panel.toggle')}
            </button>
          )}
        </>
      }
    />
  );
}
