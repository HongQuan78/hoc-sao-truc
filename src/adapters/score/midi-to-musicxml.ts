/**
 * Standard MIDI File bytes → the neutral `MidiSong` shape (CAP-4). The only
 * module that imports `@tonejs/midi` (unmaintained since 2022), so swapping
 * it touches nothing else. The pure conversion to MusicXML lives in
 * `core/midi`. Never throws (AD-12).
 */
import { Midi } from '@tonejs/midi';
import { appError, type AppError } from '../../core/errors';
import type { MidiSong } from '../../core/midi';
import { err, ok, type Result } from '../../core/result';

/** Major-key names indexed by fifths + 7, as `@tonejs/midi` reports them. */
const KEY_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];

/** Tempos outside this range (quarter BPM) are treated as missing. */
const MIN_TEMPO_BPM = 20;
const MAX_TEMPO_BPM = 400;

const isMThd = (b: Uint8Array): boolean => b.length >= 14 && b[0] === 0x4d && b[1] === 0x54 && b[2] === 0x68 && b[3] === 0x64;

/**
 * SMF text is bytes; the decoder reads them one char per byte. Most tools
 * write UTF-8 (e.g. Vietnamese track names), so re-decode when the bytes are
 * valid UTF-8 and keep the byte reading otherwise.
 */
function smfText(s: string | undefined): string {
  if (!s) return '';
  const codes = Array.from(s, (c) => c.charCodeAt(0));
  if (codes.some((c) => c > 0xff) || codes.every((c) => c < 0x80)) return s;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(codes));
  } catch {
    return s;
  }
}

export function decodeMidi(bytes: Uint8Array): Result<MidiSong, AppError> {
  if (!isMThd(bytes)) return err(appError('import.badFile', 'not a Standard MIDI File (no MThd)'));
  try {
    const midi = new Midi(bytes);
    const ppq = midi.header.ppq;
    if (!(ppq > 0)) return err(appError('import.badFile', `unusable ppq ${ppq} (SMPTE timing?)`));
    const ts = midi.header.timeSignatures[0]?.timeSignature;
    // @tonejs/midi sorts tempos and time signatures by ticks, but not key signatures.
    const firstKey = [...midi.header.keySignatures].sort((a, b) => a.ticks - b.ticks)[0];
    const keyIndex = KEY_NAMES.indexOf(firstKey?.key ?? '');
    const tempo = midi.header.tempos[0]?.bpm;
    return ok({
      name: smfText(midi.header.name),
      ppq,
      tracks: midi.tracks.map((t, index) => ({
        index,
        name: smfText(t.name),
        instrument: t.instrument?.name ?? '',
        channel: t.channel,
        percussion: Boolean(t.instrument?.percussion) || t.channel === 9,
        notes: t.notes
          .filter((n) => Number.isFinite(n.ticks) && Number.isFinite(n.durationTicks))
          .map((n) => ({ midi: n.midi, ticks: n.ticks, durationTicks: n.durationTicks })),
      })),
      tempoBpm: tempo !== undefined && tempo >= MIN_TEMPO_BPM && tempo <= MAX_TEMPO_BPM ? tempo : null,
      timeSignature: ts && ts[0] > 0 && ts[1] > 0 ? { beats: ts[0], beatType: ts[1] } : null,
      keyFifths: keyIndex >= 0 ? keyIndex - 7 : null,
    });
  } catch (e) {
    return err(appError('import.badFile', `MIDI decode failed: ${String(e)}`));
  }
}
