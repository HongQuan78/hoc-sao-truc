/**
 * Labels and render copy for the sheet (CAP-6, AD-4, AD-5): joins the pure
 * `core/musicxml` render copy with the learner's naming settings, the active
 * flute's chart and the catalog. Display strings are made here and never stored.
 */
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { appError, type AppError } from '../../core/errors';
import { fingeringFor, fingeringNameOf, naming } from '../../core/music';
import { buildRenderCopy, serializeXml } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import type { FingeringChart, HoleState, NamingSettings, Score } from '../../core/schemas';
import { renderToken, type TFunction } from '../i18n';

export type LabelInput = { naming: NamingSettings; chart: FingeringChart | null; t: TFunction };

const HOLE_KEY: Record<HoleState, string> = {
  closed: 'song.sheet.hole.closed',
  open: 'song.sheet.hole.open',
  half: 'song.sheet.hole.half',
};

/** The inline fingering diagram: one glyph per hole, hole 1 (nearest the blow hole) first. */
export const holeGlyphs = (holes: readonly HoleState[], t: TFunction): string => holes.map((h) => t(HOLE_KEY[h])).join('');

/**
 * The lyric lines under one melody note, in order and each only when enabled:
 * the name (style ≠ off), the hole diagram, the fingering name. A note the
 * chart doesn't have gets "—" on the two fingering lines.
 */
export function labelLines(midi: number, { naming: settings, chart, t }: LabelInput): string[] {
  const lines: string[] = [];
  if (settings.style !== 'off') lines.push(renderToken(t, naming(midi, { ...settings, fingeringNames: false }, null)));
  const entry = chart ? fingeringFor(midi, chart) : null;
  if (settings.holeDiagram) lines.push(entry ? holeGlyphs(entry.holes, t) : t('song.sheet.none'));
  if (settings.fingeringNames) lines.push(entry ? renderToken(t, fingeringNameOf(entry)) : t('song.sheet.none'));
  return lines;
}

/** The render copy of a stored score as XML text. Any failure is `sheet.render`. */
export function sheetXml(score: Pick<Score, 'musicXml' | 'transpose'>, input: LabelInput): Result<string, AppError> {
  const tree = parseXmlTree(score.musicXml);
  if (!tree.ok) return err(appError('sheet.render', tree.error.detail));
  const copy = buildRenderCopy(tree.value, { shift: score.transpose, labelFor: ({ midi }) => labelLines(midi, input) });
  return copy.ok ? ok(serializeXml(copy.value)) : copy;
}
