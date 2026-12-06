import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { MAX_INFLATED_BYTES, unzipMxl } from './mxl-unzip';
import { buildMidi, THREE_TRACKS } from '../../test-fixtures/midi/build';
import { decodeMidi } from './midi-to-musicxml';
import { MAX_FILE_BYTES, readScoreFile, scoreFileKind, type ScoreFileLike } from './read-file';
import { decodeXmlBytes, parseXmlTree } from './xml-tree';

const fakeFile = (name: string, bytes: Uint8Array, size = bytes.length) => {
  const arrayBuffer = vi.fn(async () => bytes.slice().buffer as ArrayBuffer);
  return { file: { name, size, arrayBuffer } satisfies ScoreFileLike, arrayBuffer };
};

const TIES = FIXTURES['ties.musicxml'];
const CONTAINER = (path: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="${path}" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;

describe('adapters/score xml-tree', () => {
  it('builds an XmlNode tree from MusicXML with a DOCTYPE', () => {
    const r = parseXmlTree(TIES);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.name).toBe('score-partwise');
    const part = r.value.children.find((c) => c.name === 'part')!;
    expect(part.attrs.id).toBe('P1');
    const note = part.children[0].children.find((c) => c.name === 'note')!;
    expect(note.children.find((c) => c.name === 'duration')?.text).toBe('1');
  });

  it('malformed XML is import.badFile', () => {
    const r = parseXmlTree('<score-partwise><part></score-partwise>');
    expect(!r.ok && r.error.code).toBe('import.badFile');
  });

  it('strips a UTF-8 or UTF-16 BOM when decoding', () => {
    const utf8 = new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8('<a>é</a>')]);
    expect(decodeXmlBytes(utf8)).toEqual({ ok: true, value: '<a>é</a>' });
    const s = '<a>Lý</a>';
    const utf16 = new Uint8Array(2 + s.length * 2);
    utf16.set([0xff, 0xfe]);
    for (let i = 0; i < s.length; i++) utf16[2 + i * 2] = s.charCodeAt(i);
    expect(decodeXmlBytes(utf16)).toEqual({ ok: true, value: s });
  });
});

describe('adapters/score decoding by declared encoding', () => {
  it('decodes a windows-1252 file with é from its XML declaration', () => {
    const ascii = strToU8('<?xml version="1.0" encoding="windows-1252"?><a>caf');
    const bytes = new Uint8Array([...ascii, 0xe9, ...strToU8('</a>')]);
    expect(decodeXmlBytes(bytes)).toEqual({ ok: true, value: '<?xml version="1.0" encoding="windows-1252"?><a>café</a>' });
  });

  it('decodes BOM-less UTF-16LE from the "<" byte pattern', () => {
    const s = '<a>Lý</a>';
    const bytes = new Uint8Array(s.length * 2);
    for (let i = 0; i < s.length; i++) bytes[i * 2] = s.charCodeAt(i);
    expect(decodeXmlBytes(bytes)).toEqual({ ok: true, value: s });
  });

  it('an unknown declared label falls back to UTF-8', () => {
    expect(decodeXmlBytes(strToU8('<?xml version="1.0" encoding="x-nope"?><a>é</a>')).ok).toBe(true);
  });
});

describe('adapters/score mxl-unzip', () => {
  it('normalises a "./" or percent-encoded container full-path', () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(CONTAINER('./L%C3%BD%20c%C3%A2y%20%C4%91a.musicxml')),
      'decoy.xml': strToU8('<decoy/>'),
      'Lý cây đa.musicxml': strToU8(TIES),
    });
    expect(unzipMxl(zip)).toEqual({ ok: true, value: TIES });
  });

  it('takes the root file named by META-INF/container.xml', () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(CONTAINER('score/song.musicxml')),
      'decoy.xml': strToU8('<decoy/>'),
      'score/song.musicxml': strToU8(TIES),
    });
    expect(unzipMxl(zip)).toEqual({ ok: true, value: TIES });
  });

  it('falls back to the first non-META .xml without a container', () => {
    const zip = zipSync({ 'META-INF/other.xml': strToU8('<x/>'), 'song.xml': strToU8(TIES) });
    expect(unzipMxl(zip)).toEqual({ ok: true, value: TIES });
  });

  it('a broken zip, an empty zip, or a zip over the inflate cap is import.badFile', () => {
    expect(unzipMxl(strToU8('not a zip at all')).ok).toBe(false);
    const empty = unzipMxl(zipSync({ 'readme.txt': strToU8('hi') }));
    expect(!empty.ok && empty.error.code).toBe('import.badFile');
    const huge = zipSync({ 'song.xml': new Uint8Array(MAX_INFLATED_BYTES + 1) }, { level: 9 });
    expect(huge.length).toBeLessThan(MAX_FILE_BYTES);
    const r = unzipMxl(huge);
    expect(!r.ok && r.error.code).toBe('import.badFile');
    expect(!r.ok && r.error.detail).toContain('inflates past');
  });

  it('an archive that under-declares its size inflates at most the declared bytes and is import.badFile', async () => {
    const big = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">${' '.repeat(25 * 1024 * 1024)}</score-partwise>`;
    expect(big.length).toBeGreaterThan(MAX_INFLATED_BYTES);
    const zip = zipSync({ 'song.xml': strToU8(big) }, { level: 9 });
    expect(zip.length).toBeLessThan(MAX_FILE_BYTES);
    // Patch the central-directory "uncompressed size" (offset 24 of the PK\1\2 header) to 100.
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let cd = -1;
    for (let i = zip.length - 46; i >= 0; i--) {
      if (view.getUint32(i, true) === 0x02014b50) {
        cd = i;
        break;
      }
    }
    expect(cd).toBeGreaterThan(0);
    expect(view.getUint32(cd + 24, true)).toBe(big.length);
    view.setUint32(cd + 24, 100, true);

    const r = unzipMxl(zip);
    // Silent truncation or an error are both fine; never more than the declared bytes.
    if (r.ok) expect(r.value.length).toBeLessThanOrEqual(100);
    const read = await readScoreFile(fakeFile('song.mxl', zip).file);
    expect(!read.ok && read.error.code).toBe('import.badFile');
  });
});

describe('adapters/score read-file', () => {
  it('accepts .musicxml, .xml, .mxl, .mid and .midi only', () => {
    expect(scoreFileKind('a.MusicXML')).toBe('musicxml');
    expect(scoreFileKind('a.xml')).toBe('musicxml');
    expect(scoreFileKind('a.mxl')).toBe('mxl');
    expect(scoreFileKind('a.mid')).toBe('midi');
    expect(scoreFileKind('a.MIDI')).toBe('midi');
    expect(scoreFileKind('a.pdf')).toBeNull();
  });

  it.each(['song.pdf', 'song.txt'])('%s is import.unsupported without reading', async (name) => {
    const { file, arrayBuffer } = fakeFile(name, strToU8('x'));
    const r = await readScoreFile(file);
    expect(!r.ok && r.error.code).toBe('import.unsupported');
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('a 6 MB file is import.tooLarge and is never read', async () => {
    const { file, arrayBuffer } = fakeFile('big.musicxml', new Uint8Array(1), 6 * 1024 * 1024);
    const r = await readScoreFile(file);
    expect(!r.ok && r.error.code).toBe('import.tooLarge');
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('reads a .musicxml into text and a tree', async () => {
    const { file } = fakeFile('Ties.musicxml', new Uint8Array([0xef, 0xbb, 0xbf, ...strToU8(TIES)]));
    const r = await readScoreFile(file);
    expect(r.ok).toBe(true);
    if (!r.ok || r.value.kind !== 'score') return;
    expect(r.value.musicXml).toBe(TIES);
    expect(r.value.root.name).toBe('score-partwise');
  });

  it('reads an .mxl into uncompressed text', async () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(CONTAINER('song.musicxml')),
      'song.musicxml': strToU8(TIES),
    });
    const r = await readScoreFile(fakeFile('song.mxl', zip).file);
    expect(r.ok && r.value.kind === 'score' && r.value.musicXml).toBe(TIES);
  });

  it('malformed XML and a broken .mxl are import.badFile', async () => {
    const xml = await readScoreFile(fakeFile('bad.xml', strToU8('<score-partwise><oops></score-partwise>')).file);
    expect(!xml.ok && xml.error.code).toBe('import.badFile');
    const mxl = await readScoreFile(fakeFile('bad.mxl', strToU8('PK nope')).file);
    expect(!mxl.ok && mxl.error.code).toBe('import.badFile');
  });
});

describe('adapters/score midi-to-musicxml (CAP-4)', () => {
  it('decodes a 3-track fixture written with @tonejs/midi into a MidiSong', () => {
    const r = decodeMidi(buildMidi(THREE_TRACKS));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const song = r.value;
    expect(song.ppq).toBe(480);
    expect(song.tempoBpm).toBeCloseTo(90, 3);
    expect(song.timeSignature).toEqual({ beats: 3, beatType: 4 });
    expect(song.keyFifths).toBe(2);
    const melody = song.tracks.find((t) => t.name === 'Sáo')!;
    expect(melody.notes.map((n) => n.midi)).toEqual([74, 76, 78, 79, 81]);
    expect(melody.notes[3]).toEqual({ midi: 79, ticks: 1440, durationTicks: 960 });
    expect(melody.percussion).toBe(false);
    expect(song.tracks.find((t) => t.name === 'Drums')!.percussion).toBe(true);
  });

  it('UTF-8 track names (as most tools write them) are decoded', () => {
    // The writer emits one byte per char, so pre-encode the UTF-8 bytes as chars.
    const utf8 = String.fromCharCode(...new TextEncoder().encode('Sáo trúc Lý ngựa ô'));
    const r = decodeMidi(buildMidi({ tracks: [{ name: utf8, notes: [[74, 0, 1]] }] }));
    expect(r.ok && r.value.tracks[0].name).toBe('Sáo trúc Lý ngựa ô');
  });

  it.each([
    ['Bb', -2],
    ['Eb', -3],
    ['F#', 6],
    ['A', 3],
    ['C', 0],
  ])('key signature %s decodes to fifths %i', (key, fifths) => {
    const r = decodeMidi(buildMidi({ key, tracks: [{ name: 'A', notes: [[74, 0, 1]] }] }));
    expect(r.ok && r.value.keyFifths).toBe(fifths);
  });

  it.each([6e7, 10, 401])('an absurd tempo (%d bpm) is treated as missing', (bpm) => {
    const r = decodeMidi(buildMidi({ tempoBpm: bpm, tracks: [{ name: 'A', notes: [[74, 0, 1]] }] }));
    expect(r.ok && r.value.tempoBpm).toBeNull();
  });

  it('a file without meta-events has null tempo, time and key', () => {
    const r = decodeMidi(buildMidi({ tracks: [{ name: 'A', notes: [[72, 0, 1]] }] }));
    expect(r.ok && r.value).toMatchObject({ tempoBpm: null, timeSignature: null, keyFifths: null });
  });

  it.each([
    ['random bytes', strToU8('not a midi file at all')],
    ['a truncated header', strToU8('MThd')],
    ['a cut-off file', buildMidi(THREE_TRACKS).slice(0, 40)],
  ])('%s is import.badFile, never a throw', (_, bytes) => {
    const r = decodeMidi(bytes);
    expect(!r.ok && r.error.code).toBe('import.badFile');
  });

  it('readScoreFile hands a .mid over as a decoded song', async () => {
    const r = await readScoreFile(fakeFile('ba-be.mid', buildMidi(THREE_TRACKS)).file);
    expect(r.ok && r.value.kind).toBe('midi');
    const bad = await readScoreFile(fakeFile('bad.midi', strToU8('MThd garbage garbage')).file);
    expect(!bad.ok && bad.error.code).toBe('import.badFile');
  });
});
