import { useMemo } from 'react';
import { loadChart } from '../../app/content/fingering';
import { isRetiredStarter, type StarterInfo } from '../../app/stores/library-store';
import { useActiveProfile } from '../../app/stores/profile-store';
import type { TimelineBar } from '../../core/musicxml';
import type { FingeringChart, Score } from '../../core/schemas';
import { barAtBeat } from '../../core/timing';

/** The difficulty word key (DESIGN.md → difficulty-tag: always a word, never colour alone). */
export const LEVEL_KEY: Record<1 | 2 | 3, string> = { 1: 'library.level.easy', 2: 'library.level.medium', 3: 'library.level.hard' };

export type SongMeta = {
  /** Present for a current starter song: its origin key and difficulty. */
  starter: StarterInfo | null;
  /** The origin line's i18n key. */
  originKey: string;
  midi: boolean;
};

/** The score's title-block facts, as the Library card shows them. */
export function songMetaOf(score: Score, starters: Record<string, StarterInfo>): SongMeta {
  const starter = starters[score.id] ?? null;
  const midi = score.source === 'midi';
  const originKey = starter
    ? starter.originKey
    : isRetiredStarter(score, starters)
      ? 'library.origin.retired'
      : midi
        ? 'library.origin.midi'
        : 'library.origin.imported';
  return { starter, originKey, midi };
}

/** The bar a beat falls in, on the unrolled timeline (null without bars). */
export function barOf(bars: readonly TimelineBar[], beat: number): TimelineBar | null {
  if (bars.length === 0) return null;
  return bars[Math.max(0, Math.min(bars.length - 1, barAtBeat(bars, beat)))] ?? null;
}

/**
 * The label of the song's last printed bar (highest measureIndex), the readout's
 * total: from the same label source as the current bar, so a pickup (bar 0)
 * still ends on "Ô 8 / 8".
 */
export function lastBarLabel(bars: readonly TimelineBar[]): string {
  let last = bars[0];
  for (const b of bars) if (b.measureIndex > last.measureIndex) last = b;
  return last.measureLabel;
}

/** The active flute's fingering chart (null without a profile or a usable chart). */
export function useActiveChart(): FingeringChart | null {
  const profile = useActiveProfile();
  return useMemo(() => {
    if (!profile) return null;
    const r = loadChart(profile.tong, profile.holes);
    return r.ok ? r.value : null;
  }, [profile]);
}
