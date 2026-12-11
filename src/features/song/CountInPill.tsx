/**
 * The count-in pill (key-song-practice mock): a dark pill at the top of the
 * stage with "Đếm vào…", the bar's time signature and tempo, and one circle
 * per beat (the sounding one jade). It goes on the downbeat. It never covers
 * the cursor: when the cursor sits under the pill's place at the top, the
 * pill moves to the bottom of the stage, above the dock.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../app/i18n';
import { useTransportStore } from '../../app/transport';
import { barOf } from './song-meta';

const overlaps = (a: DOMRect, b: DOMRect): boolean =>
  a.width > 0 && b.width > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

export function CountInPill({ cursorSelector = '.sheet__cursor' }: { cursorSelector?: string }) {
  const t = useT();
  const counting = useTransportStore((s) => s.countingIn);
  const beat = useTransportStore((s) => s.countInBeat);
  const beats = useTransportStore((s) => s.countInBeats);
  const bpm = useTransportStore((s) => s.countInBpm);
  const bar = useTransportStore((s) => (s.countingIn ? barOf(s.bars, s.positionBeat) : null));
  const pill = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<'top' | 'bottom'>('top');

  // Measured once per count-in, before paint: the cursor is where the run starts.
  useLayoutEffect(() => {
    if (!counting) {
      setPlace('top');
      return;
    }
    const cursor = document.querySelector<HTMLElement>(cursorSelector);
    if (!pill.current || !cursor || cursor.hidden) return;
    if (overlaps(pill.current.getBoundingClientRect(), cursor.getBoundingClientRect())) setPlace('bottom');
  }, [counting, cursorSelector]);

  if (!counting) return null;
  return (
    <div ref={pill} className="count-in" data-place={place} data-testid="count-in">
      <div className="count-in__text">
        <p className="count-in__title" role="status">
          {t('song.countIn.title')}
        </p>
        {bar && (
          <p className="count-in__sub">
            {t('song.countIn.sub', { beats: bar.beats, beatType: bar.beatType, bpm })}
          </p>
        )}
      </div>
      <ol className="count-in__beats" aria-hidden="true">
        {Array.from({ length: beats }, (_, i) => (
          <li key={i} className="count-in__beat" data-state={i + 1 < beat ? 'done' : i + 1 === beat ? 'now' : 'todo'}>
            {i + 1}
          </li>
        ))}
      </ol>
    </div>
  );
}
