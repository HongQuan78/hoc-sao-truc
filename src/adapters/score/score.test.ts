import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { FIXTURES } from '../../test-fixtures/musicxml/golden';
import { MAX_INFLATED_BYTES, unzipMxl } from './mxl-unzip';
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
});

describe('adapters/score read-file', () => {
  it('accepts .musicxml, .xml and .mxl only', () => {
    expect(scoreFileKind('a.MusicXML')).toBe('musicxml');
    expect(scoreFileKind('a.xml')).toBe('musicxml');
    expect(scoreFileKind('a.mxl')).toBe('mxl');
    expect(scoreFileKind('a.mid')).toBeNull();
    expect(scoreFileKind('a.pdf')).toBeNull();
  });

  it.each(['song.mid', 'song.pdf'])('%s is import.unsupported without reading', async (name) => {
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
    if (!r.ok) return;
    expect(r.value.musicXml).toBe(TIES);
    expect(r.value.root.name).toBe('score-partwise');
  });

  it('reads an .mxl into uncompressed text', async () => {
    const zip = zipSync({
      'META-INF/container.xml': strToU8(CONTAINER('song.musicxml')),
      'song.musicxml': strToU8(TIES),
    });
    const r = await readScoreFile(fakeFile('song.mxl', zip).file);
    expect(r.ok && r.value.musicXml).toBe(TIES);
  });

  it('malformed XML and a broken .mxl are import.badFile', async () => {
    const xml = await readScoreFile(fakeFile('bad.xml', strToU8('<score-partwise><oops></score-partwise>')).file);
    expect(!xml.ok && xml.error.code).toBe('import.badFile');
    const mxl = await readScoreFile(fakeFile('bad.mxl', strToU8('PK nope')).file);
    expect(!mxl.ok && mxl.error.code).toBe('import.badFile');
  });
});
