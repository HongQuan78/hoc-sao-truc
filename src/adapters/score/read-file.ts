/**
 * Reads a learner's score file (CAP-3, CAP-4): extension and size checks
 * before any read, then `.mxl` unzip, text decoding and XML parsing, or MIDI
 * decoding. Never throws (AD-12).
 */
import { appError, type AppError } from '../../core/errors';
import type { MidiSong } from '../../core/midi';
import type { XmlNode } from '../../core/musicxml';
import { err, ok, type Result } from '../../core/result';
import { decodeMidi } from './midi-to-musicxml';
import { unzipMxl } from './mxl-unzip';
import { decodeXmlBytes, parseXmlTree } from './xml-tree';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** File-picker `accept` value. */
export const SCORE_FILE_ACCEPT = '.musicxml,.xml,.mxl,.mid,.midi';

export type ScoreFileKind = 'musicxml' | 'mxl' | 'midi';

export type ReadScore = {
  kind: 'score';
  fileName: string;
  /** Decoded, uncompressed XML text with the BOM stripped — stored as-is (AD-5). */
  musicXml: string;
  root: XmlNode;
};

/** A decoded MIDI file, converted to MusicXML only after the learner's choices. */
export type ReadMidi = { kind: 'midi'; fileName: string; song: MidiSong };

export type ReadFile = ReadScore | ReadMidi;

/** The kind of score a file name promises, or null for anything we don't read. */
export function scoreFileKind(fileName: string): ScoreFileKind | null {
  const name = fileName.toLowerCase();
  if (name.endsWith('.mxl')) return 'mxl';
  if (name.endsWith('.musicxml') || name.endsWith('.xml')) return 'musicxml';
  if (name.endsWith('.mid') || name.endsWith('.midi')) return 'midi';
  return null;
}

/** The subset of `File` the reader needs (easy to fake in tests). */
export type ScoreFileLike = Pick<File, 'name' | 'size' | 'arrayBuffer'>;

export async function readScoreFile(file: ScoreFileLike): Promise<Result<ReadFile, AppError>> {
  const kind = scoreFileKind(file.name);
  if (!kind) return err(appError('import.unsupported', `extension of ${file.name}`));
  if (file.size > MAX_FILE_BYTES) return err(appError('import.tooLarge', `${file.size} bytes`));

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (e) {
    return err(appError('import.badFile', `read failed: ${String(e)}`));
  }
  if (kind === 'midi') {
    const song = decodeMidi(bytes);
    return song.ok ? ok({ kind: 'midi', fileName: file.name, song: song.value }) : song;
  }
  const text = kind === 'mxl' ? unzipMxl(bytes) : decodeXmlBytes(bytes);
  if (!text.ok) return text;
  const root = parseXmlTree(text.value);
  if (!root.ok) return root;
  return ok({ kind: 'score', fileName: file.name, musicXml: text.value, root: root.value });
}
