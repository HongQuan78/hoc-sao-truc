/**
 * Import pipeline (CAP-3, CAP-5): file → checks → XML → parsed score → range
 * report. Features reach `adapters/score` only through here. This module
 * pulls in the unzip code, so it is imported only by the (lazy) Import dialog.
 */
import { readScoreFile, SCORE_FILE_ACCEPT, type ScoreFileLike } from '../../adapters/score/read-file';
import type { AppError } from '../../core/errors';
import { checkRange, rangeOf, suggestTranspose, type MidiRange, type RangeCheck } from '../../core/music';
import { parseScore, type ParsedNote, type ScoreMeta } from '../../core/musicxml';
import { ok, type Result } from '../../core/result';
import type { InstrumentProfile } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { loadChart } from '../content/fingering';

export { SCORE_FILE_ACCEPT };

/** A parsed file waiting for the learner to save it. */
export type ImportDraft = {
  fileName: string;
  /** Decoded, uncompressed XML: stored exactly as-is (AD-5). */
  musicXml: string;
  meta: ScoreMeta;
  /** Sounding, untransposed. */
  notes: ParsedNote[];
};

/** Reads and parses a dropped or chosen file. Never throws (AD-12). */
export async function prepareImport(file: ScoreFileLike): Promise<Result<ImportDraft, AppError>> {
  const read = await readScoreFile(file);
  if (!read.ok) {
    recordErrorCode(read.error.code);
    return read;
  }
  // Let "Đang đọc file…" paint before the synchronous parse of a large file.
  await new Promise((r) => setTimeout(r, 0));
  const parsed = parseScore(read.value.root, read.value.fileName);
  if (!parsed.ok) {
    recordErrorCode(parsed.error.code);
    return parsed;
  }
  return ok({ fileName: read.value.fileName, musicXml: read.value.musicXml, ...parsed.value });
}

/** The active flute's range from its chart (AD-4), or null without a usable profile/chart. */
export function activeRange(profile: Pick<InstrumentProfile, 'tong' | 'holes'> | null): MidiRange | null {
  if (!profile) return null;
  const chart = loadChart(profile.tong, profile.holes);
  return chart.ok ? rangeOf(chart.value) : null;
}

export type RangeReport = {
  range: MidiRange;
  check: RangeCheck<ParsedNote>;
  /** 0 when everything fits, the smallest fitting shift otherwise, null when none fits. */
  suggestion: number | null;
};

export function rangeReport(notes: readonly ParsedNote[], range: MidiRange): RangeReport {
  return { range, check: checkRange(notes, range), suggestion: suggestTranspose(notes, range) };
}
