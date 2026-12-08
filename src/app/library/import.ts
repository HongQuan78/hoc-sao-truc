/**
 * Import pipeline (CAP-3, CAP-4, CAP-5): file → checks → XML → parsed score →
 * range report. A MIDI file stops first for the learner's choices (track,
 * grid, key/time) and is then converted to MusicXML that takes the very same
 * path (AD-5). Features reach `adapters/score` only through here. This module
 * pulls in the unzip and MIDI code, so it is imported only by the (lazy)
 * Import dialog.
 */
import { readScoreFile, SCORE_FILE_ACCEPT, scoreFileKind, type ScoreFileLike } from '../../adapters/score/read-file';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { appError, type AppError } from '../../core/errors';
import {
  meloCandidates,
  melodyLine,
  midiDefaults,
  preferredCandidate,
  STEPS_PER_QUARTER,
  toMusicXml,
  validTime,
  type Grid,
  type MelodyCandidate,
  type MelodyLine,
  type MidiDefaults,
  type MidiSong,
} from '../../core/midi';
import { checkRange, rangeOf, suggestTranspose, type MidiRange, type RangeCheck } from '../../core/music';
import {
  keepOnlyPart,
  listParts,
  MAX_UNROLLED_MEASURES,
  parseScore,
  serializeXml,
  type ParsedNote,
  type ScoreMeta,
  type XmlNode,
} from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import type { InstrumentProfile, TimeSignature } from '../../core/schemas';
import { recordErrorCode } from '../error-boundary/diagnostics';
import { loadChart } from '../content/fingering';

export { SCORE_FILE_ACCEPT };
export type { Grid, MelodyCandidate, MelodyLine, MidiDefaults };
export { GRIDS } from '../../core/midi';

/** A parsed file waiting for the learner to save it. */
export type ImportDraft = {
  fileName: string;
  /** Decoded, uncompressed XML (or the MIDI conversion): stored exactly as-is (AD-5). */
  musicXml: string;
  meta: ScoreMeta;
  /** Sounding, untransposed. */
  notes: ParsedNote[];
  source: 'musicxml' | 'midi';
  /** MIDI only: live-played timing, so the preview repeats the warning. */
  offGrid?: boolean;
};

/** A decoded MIDI file waiting for the track / grid / key-time choices. */
export type MidiImport = {
  fileName: string;
  title: string;
  song: MidiSong;
  /** Melodic tracks in file order; never empty. */
  candidates: MelodyCandidate[];
  /** The preselected candidate's track index. */
  preferredTrack: number;
};

/** One usable part of a multi-part MusicXML file, as the draft that saving it would store. */
export type PartDraft = {
  /** The `<part>` id. */
  id: string;
  /** Its `<part-name>`, '' when the file gives none. */
  name: string;
  /** Its own summary and notes; `musicXml` keeps only this part. */
  draft: ImportDraft;
};

/** A MusicXML file with two or more parts that have notes: the learner picks the melody first. */
export type PartsImport = {
  fileName: string;
  /** In part-list order; at least two. */
  parts: PartDraft[];
};

export type ImportStart =
  | { kind: 'draft'; draft: ImportDraft }
  | { kind: 'midi'; midi: MidiImport }
  | { kind: 'parts'; parts: PartsImport };

export type MidiChoice = { trackIndex: number; grid: Grid; keyFifths: number; time: TimeSignature };

function fail<T>(error: AppError): Result<T, AppError> {
  recordErrorCode(error.code);
  return err(error);
}

const stripExtension = (name: string): string => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
};

/** Reads a dropped or chosen file: a draft to preview, or a MIDI file needing choices. Never throws (AD-12). */
export async function prepareImport(file: ScoreFileLike): Promise<Result<ImportStart, AppError>> {
  const read = await readScoreFile(file);
  if (!read.ok) return fail(read.error);
  // Let "Đang đọc file…" paint before the synchronous parse of a large file.
  await new Promise((r) => setTimeout(r, 0));
  if (read.value.kind === 'midi') {
    const { song, fileName } = read.value;
    const candidates = meloCandidates(song);
    const preferred = preferredCandidate(candidates);
    if (!preferred) return fail(appError('import.noMelody', 'MIDI has no melodic track with notes'));
    const title = song.name.trim() || stripExtension(fileName.split(/[\\/]/).pop() ?? fileName);
    return ok({ kind: 'midi', midi: { fileName, title, song, candidates, preferredTrack: preferred.trackIndex } });
  }
  const { root, fileName, musicXml } = read.value;
  const parts = listParts(root);
  if (parts.length < 2) {
    // One usable part (or none): straight to the preview, the file stored as it came when part 1 is the melody.
    const parsed = parseScore(root, fileName);
    if (parsed.ok) return ok({ kind: 'draft', draft: { fileName, musicXml, source: 'musicxml', ...parsed.value } });
    if (parts.length === 0) return fail(parsed.error);
  }
  const drafts: PartDraft[] = [];
  for (const part of parts) {
    const draft = partDraft(root, fileName, part.id);
    if (!draft.ok) return fail(draft.error);
    drafts.push({ ...part, draft: draft.value });
  }
  if (drafts.length === 1) return ok({ kind: 'draft', draft: drafts[0].draft });
  return ok({ kind: 'parts', parts: { fileName, parts: drafts } });
}

/** A draft of one part: its own summary, and MusicXML that keeps only that part (what gets stored). */
function partDraft(root: XmlNode, fileName: string, partId: string): Result<ImportDraft, AppError> {
  const parsed = parseScore(root, fileName, partId);
  if (!parsed.ok) return parsed;
  const kept = keepOnlyPart(root, partId);
  if (!kept.ok) return kept;
  return ok({ fileName, musicXml: serializeXml(kept.value), source: 'musicxml', ...parsed.value });
}

/**
 * The part preselected at the part step: the fewest notes outside the flute's
 * range (any part when the range is unknown), then the highest average pitch,
 * then the first in the file.
 */
export function preferredPart<T extends { draft: Pick<ImportDraft, 'notes'> }>(parts: readonly T[], range: MidiRange | null): T | null {
  let best: { part: T; outside: number; average: number } | null = null;
  for (const part of parts) {
    const { notes } = part.draft;
    if (notes.length === 0) continue;
    const outside = range ? checkRange(notes, range).outOfRange.length : 0;
    const average = notes.reduce((sum, n) => sum + n.midi, 0) / notes.length;
    if (!best || outside < best.outside || (outside === best.outside && average > best.average)) best = { part, outside, average };
  }
  return best?.part ?? null;
}

/** The quantise-step preview for a track and grid (live stats, off-grid warning). */
export const midiLine = (midi: MidiImport, trackIndex: number, grid: Grid): MelodyLine => melodyLine(midi.song, trackIndex, grid);

/** Key/time prefill for a track: file meta-events, else guessed key and 4/4. */
export const midiPrefill = (midi: MidiImport, trackIndex: number): MidiDefaults => midiDefaults(midi.song, trackIndex);

/**
 * The learner's choices → MusicXML → the same `parseXmlTree` → `parseScore`
 * path as a MusicXML file (AD-5), as a draft with `source: 'midi'`.
 */
export function convertMidi(midi: MidiImport, choice: MidiChoice): Result<ImportDraft, AppError> {
  const line = melodyLine(midi.song, choice.trackIndex, choice.grid);
  if (line.notes.length === 0) return fail(appError('import.noMelody', `track ${choice.trackIndex} has no notes`));
  // A note at an absurd tick would build a gigantic string before parseScore rejects it: refuse up front.
  const stepsPerQuarter = STEPS_PER_QUARTER[choice.grid];
  const time = validTime(choice.time);
  const barSteps = (time.beats * 4 * stepsPerQuarter) / time.beatType;
  const lastEnd = line.notes.reduce((m, n) => Math.max(m, n.start + n.duration), 0);
  const bars = Math.ceil(lastEnd / barSteps);
  if (bars > MAX_UNROLLED_MEASURES) return fail(appError('import.badFile', `MIDI would need ${bars} bars`));
  const musicXml = toMusicXml({
    notes: line.notes,
    stepsPerQuarter,
    keyFifths: choice.keyFifths,
    time: choice.time,
    tempoBpm: midiDefaults(midi.song, choice.trackIndex).tempoBpm,
    title: midi.title,
  });
  const tree = parseXmlTree(musicXml);
  if (!tree.ok) return fail(tree.error);
  const parsed = parseScore(tree.value, midi.fileName);
  if (!parsed.ok) return fail(parsed.error);
  return ok({ fileName: midi.fileName, musicXml, source: 'midi', offGrid: line.offGrid, ...parsed.value });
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

/** Whether a file name is a MIDI file (its errors get MIDI-specific next steps). */
export const isMidiFileName = (fileName: string): boolean => scoreFileKind(fileName) === 'midi';
