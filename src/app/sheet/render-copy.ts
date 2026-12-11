/**
 * Labels and render copy for the sheet (CAP-6, AD-4, AD-5): joins the pure
 * `core/musicxml` render copy with the learner's naming settings, the active
 * flute's chart and the catalog. Display strings are made here and never stored.
 *
 * Fingering is drawn, never typed (DESIGN.md → fingering-diagram): the
 * diagram line is a fixed-width placeholder lyric that reserves the slot, and
 * the overlay (`use-sheet-diagrams`) draws the bamboo diagram there from the
 * hole states this module hands out per note.
 */
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { appError, type AppError } from '../../core/errors';
import { fingeringFor, fingeringNameOf, naming } from '../../core/music';
import { buildRenderCopy, DIAGRAM_SLOT_TEXT, noteKeyOf, serializeXml } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import type { FingeringChart, HoleState, NamingSettings, Score } from '../../core/schemas';
import { renderToken, type TFunction } from '../i18n';

export type LabelInput = { naming: NamingSettings; chart: FingeringChart | null; t: TFunction };

/** The placeholder text of the diagram line (re-exported for tests and the overlay). */
export const DIAGRAM_SLOT = DIAGRAM_SLOT_TEXT;

/**
 * The lyric lines under one melody note, in order and each only when enabled:
 * the name (style ≠ off), the diagram slot, the fingering name. A note the
 * chart doesn't have gets "—" on the two fingering lines (the row keeps its place).
 */
export function labelLines(midi: number, { naming: settings, chart, t }: LabelInput): string[] {
  const lines: string[] = [];
  if (settings.style !== 'off') lines.push(renderToken(t, naming(midi, { ...settings, fingeringNames: false }, null)));
  const entry = chart ? fingeringFor(midi, chart) : null;
  if (settings.holeDiagram) lines.push(entry ? DIAGRAM_SLOT : t('song.sheet.none'));
  if (settings.fingeringNames) lines.push(entry ? renderToken(t, fingeringNameOf(entry)) : t('song.sheet.none'));
  return lines;
}

/** What the overlay draws for one note: its holes (hole 1 first) and the diagram's accessible name. */
export type SheetDiagram = { holes: readonly HoleState[]; label: string };

/**
 * Which label line is which, and the diagram per drawn note (passless key
 * `measureIndex:beatInMeasure`). A line index is null when that line is off.
 */
export type SheetLabels = {
  nameLine: number | null;
  diagramLine: number | null;
  diagrams: ReadonlyMap<string, SheetDiagram>;
};

/** The label rows a naming setting turns on. */
export function labelRows(settings: NamingSettings): Pick<SheetLabels, 'nameLine' | 'diagramLine'> {
  const nameLine = settings.style !== 'off' ? 0 : null;
  const diagramLine = settings.holeDiagram ? (nameLine === null ? 0 : 1) : null;
  return { nameLine, diagramLine };
}

/** The render copy of a stored score (XML text) and its label map. Any failure is `sheet.render`. */
export function sheetCopy(score: Pick<Score, 'musicXml' | 'transpose'>, input: LabelInput): Result<{ xml: string; labels: SheetLabels }, AppError> {
  const tree = parseXmlTree(score.musicXml);
  if (!tree.ok) return err(appError('sheet.render', tree.error.detail));
  const diagrams = new Map<string, SheetDiagram>();
  const rows = labelRows(input.naming);
  const copy = buildRenderCopy(tree.value, {
    shift: score.transpose,
    labelFor: ({ midi, measureIndex, beatInMeasure }) => {
      const entry = rows.diagramLine !== null && input.chart ? fingeringFor(midi, input.chart) : null;
      if (entry) {
        const key = noteKeyOf(measureIndex, beatInMeasure, 0).split(':').slice(0, 2).join(':');
        diagrams.set(key, { holes: entry.holes, label: input.t('song.sheet.diagram', { name: renderToken(input.t, fingeringNameOf(entry)) }) });
      }
      return labelLines(midi, input);
    },
  });
  return copy.ok ? ok({ xml: serializeXml(copy.value), labels: { ...rows, diagrams } }) : copy;
}

/** The render copy of a stored score as XML text. Any failure is `sheet.render`. */
export function sheetXml(score: Pick<Score, 'musicXml' | 'transpose'>, input: LabelInput): Result<string, AppError> {
  const copy = sheetCopy(score, input);
  return copy.ok ? ok(copy.value.xml) : copy;
}
