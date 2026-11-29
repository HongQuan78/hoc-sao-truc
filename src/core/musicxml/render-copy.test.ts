import { describe, expect, it } from 'vitest';
import { FIXTURES, GOLDEN, xmlToNode } from '../../test-fixtures/musicxml/golden';
import { parseScore } from './parse';
import { buildRenderCopy, serializeXml, shiftFifths, spellPitch, type LabelContext } from './render-copy';
import { child, childrenNamed, descendants, textAt, type XmlNode } from './xml-node';

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = (note: XmlNode): number => {
  const p = child(note, 'pitch')!;
  return (Number(textAt(p, 'octave')) + 1) * 12 + STEP_PC[textAt(p, 'step')] + Number(textAt(p, 'alter') || 0);
};
const lyricsOf = (note: XmlNode): string[] => childrenNamed(note, 'lyric').map((l) => textAt(l, 'text'));
const notesOf = (part: XmlNode): XmlNode[] => childrenNamed(part, 'measure').flatMap((m) => childrenNamed(m, 'note'));

/** A label that encodes its context, so tests can check which note got which label. */
const echo = (ctx: LabelContext) => [`${ctx.measureIndex}:${ctx.beatInMeasure}`, String(ctx.midi)];

function copyOf(xml: string, shift = 0, labelFor: (c: LabelContext) => readonly string[] = echo): XmlNode {
  const r = buildRenderCopy(xmlToNode(xml), { shift, labelFor });
  if (!r.ok) throw new Error(r.error.detail);
  return r.value;
}

describe('core/musicxml render copy (AD-5)', () => {
  it.each(Object.keys(GOLDEN))('%s: labels exactly the melody notes, once each, at pass-0 keys', (name) => {
    const copy = copyOf(FIXTURES[name]);
    const labelled = descendants(copy, 'note')
      .map(lyricsOf)
      .filter((l) => l.length > 0);
    const expected = new Map<string, number>();
    for (const [key, midi] of GOLDEN[name].rows) expected.set(key.split(':').slice(0, 2).join(':'), midi);
    expect(labelled.map((l) => l[0]).sort()).toEqual([...expected.keys()].sort());
    for (const [pos, midi] of labelled) expect(Number(midi)).toBe(expected.get(pos));
  });

  it('keeps the parser view of the copy identical (keys and sounding midi)', () => {
    for (const name of Object.keys(GOLDEN)) {
      const parsed = parseScore(xmlToNode(serializeXml(copyOf(FIXTURES[name]))), name);
      expect(parsed.ok && parsed.value.notes.map((n) => [n.noteKey, n.midi]), name).toEqual(
        GOLDEN[name].rows.map(([k, m]) => [k, m]),
      );
    }
  });

  it('chords: only the top note gets lyrics, whatever its written position', () => {
    const [, e, g, a, f] = notesOf(child(copyOf(FIXTURES['chords.musicxml']), 'part')!);
    expect(lyricsOf(g)).toEqual(['0:0', '79']);
    expect(lyricsOf(e)).toEqual([]);
    expect(lyricsOf(a)).toEqual(['0:1', '81']);
    expect(lyricsOf(f)).toEqual([]);
  });

  it('ties: the continuation gets no lyrics', () => {
    const notes = notesOf(child(copyOf(FIXTURES['ties.musicxml']), 'part')!);
    expect(notes.map((n) => lyricsOf(n).length)).toEqual([2, 2, 2, 0, 2]);
  });

  it('two voices: voice 2 and part 2 get no lyrics, and the shorter part is padded', () => {
    const copy = copyOf(FIXTURES['two-voices.musicxml']);
    const [p1, p2] = childrenNamed(copy, 'part');
    expect(notesOf(p1).map((n) => lyricsOf(n).length)).toEqual([2, 2, 0, 0, 2]);
    expect(notesOf(p2).every((n) => lyricsOf(n).length === 0)).toBe(true);
    expect(childrenNamed(p2, 'measure').map((m) => m.attrs.number)).toEqual(['1', '2']);
  });

  it('grace and cue notes and rests get no lyrics', () => {
    const copy = copyOf(FIXTURES['grace.musicxml']);
    for (const n of descendants(copy, 'note')) {
      if (child(n, 'grace') || child(n, 'cue') || child(n, 'rest')) expect(lyricsOf(n)).toEqual([]);
    }
  });

  it('lines are numbered in order, after notations and before <play>', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>4</duration><notations><fermata/></notations><lyric number="1"><text>la</text></lyric><play/></note>
    </measure></part></score-partwise>`;
    const note = descendants(copyOf(xml, 0, () => ['Rê', '●●●●●●', 'bịt 6 lỗ']), 'note')[0];
    expect(note.children.map((c) => c.name)).toEqual(['pitch', 'duration', 'notations', 'lyric', 'lyric', 'lyric', 'play']);
    expect(childrenNamed(note, 'lyric').map((l) => [l.attrs.number, textAt(l, 'text'), textAt(l, 'syllabic')])).toEqual([
      ['1', 'Rê', 'single'],
      ['2', '●●●●●●', 'single'],
      ['3', 'bịt 6 lỗ', 'single'],
    ]);
  });

  it('removes existing lyrics everywhere, also when no label lines are wanted', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions></attributes>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><lyric><text>la</text></lyric></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><voice>2</voice><lyric><text>li</text></lyric></note>
    </measure></part></score-partwise>`;
    expect(descendants(copyOf(xml, 0, () => []), 'lyric')).toEqual([]);
  });

  it('transpose fixture: pitches become sounding, <transpose> is removed, the key moves and notes are respelt with flats', () => {
    const copy = copyOf(FIXTURES['transpose.musicxml']);
    expect(descendants(copy, 'transpose')).toEqual([]);
    const notes = descendants(copy, 'note');
    expect(notes.map(midiOf)).toEqual([72, 73, 72]);
    // Bar 1 sounds a tone lower: F major (−1) → E♭ major (−3); the C♯ (73) is spelt D♭.
    expect(textAt(descendants(copy, 'key')[0], 'fifths')).toBe('-3');
    expect(child(notes[1], 'pitch')!.children.map((c) => c.text)).toEqual(['D', '-1', '5']);
  });

  it('Score.transpose = 2: D5 → E5, key 2 → 4, labels get the sounding midi (design-notes example)', () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions><key><fifths>2</fifths></key><transpose><chromatic>0</chromatic></transpose></attributes>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration></note>
      <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><accidental>sharp</accidental><duration>2</duration></note>
    </measure></part></score-partwise>`;
    const seen: number[] = [];
    const copy = copyOf(xml, 2, (c) => {
      seen.push(c.midi);
      return ['Mi', '●●●●●○'];
    });
    const [d, fs] = descendants(copy, 'note');
    expect(child(d, 'pitch')!.children.map((c) => [c.name, c.text])).toEqual([
      ['step', 'E'],
      ['octave', '5'],
    ]);
    expect(midiOf(fs)).toBe(80);
    expect(child(fs, 'accidental')).toBeUndefined();
    expect(textAt(descendants(copy, 'key')[0], 'fifths')).toBe('4');
    expect(seen).toEqual([76, 80]);
    expect(serializeXml(d)).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><lyric number="1"><syllabic>single</syllabic><text>Mi</text></lyric><lyric number="2"><syllabic>single</syllabic><text>●●●●●○</text></lyric></note>',
    );
  });

  it('a shift that cancels <transpose> leaves the written pitches exactly as they were', () => {
    const xml = FIXTURES['transpose.musicxml'];
    const before = descendants(xmlToNode(xml), 'pitch');
    // Bar 1 has chromatic −2: Score.transpose = +2 cancels it there.
    const copy = copyOf(xml, 2);
    expect(descendants(copy, 'pitch')[0]).toEqual(before[0]);
    expect(descendants(copy, 'pitch')[1]).toEqual(before[1]);
    expect(textAt(descendants(copy, 'key')[0], 'fifths')).toBe('-1');
  });

  it('never modifies the input tree', () => {
    const root = xmlToNode(FIXTURES['transpose.musicxml']);
    const snapshot = JSON.stringify(root);
    copyOf(FIXTURES['transpose.musicxml'], 3);
    buildRenderCopy(root, { shift: 3, labelFor: echo });
    expect(JSON.stringify(root)).toBe(snapshot);
  });

  it('fails with sheet.render, never throws, on a non-score tree', () => {
    const r = buildRenderCopy(xmlToNode('<foo/>'), { shift: 0, labelFor: echo });
    expect(!r.ok && r.error.code).toBe('sheet.render');
    const empty = buildRenderCopy(xmlToNode('<score-partwise/>'), { shift: 0, labelFor: echo });
    expect(!empty.ok && empty.error.code).toBe('sheet.render');
  });
});

describe('render-copy helpers', () => {
  it('shiftFifths moves by 7 per semitone, normalised to −5..+6', () => {
    expect(shiftFifths(2, 2)).toBe(4);
    expect(shiftFifths(0, 1)).toBe(-5);
    expect(shiftFifths(-1, -2)).toBe(-3);
    expect(shiftFifths(0, 6)).toBe(6);
    expect(shiftFifths(3, 12)).toBe(3);
  });

  it('spellPitch uses sharps for fifths ≥ 0 and flats otherwise', () => {
    expect(spellPitch(73, 0).map((c) => c.text)).toEqual(['C', '1', '5']);
    expect(spellPitch(73, -2).map((c) => c.text)).toEqual(['D', '-1', '5']);
    expect(spellPitch(60, 3).map((c) => c.text)).toEqual(['C', '4']);
  });

  it('serializeXml escapes text and attributes and self-closes empty elements', () => {
    const xml = serializeXml({ name: 'a', attrs: { t: 'x"<&' }, children: [{ name: 'b', attrs: {}, children: [], text: '' }], text: '1 < 2 & 3' });
    expect(xml).toBe('<?xml version="1.0" encoding="UTF-8"?><a t="x&quot;&lt;&amp;">1 &lt; 2 &amp; 3<b/></a>');
    expect(xmlToNode(xml)).toEqual({ name: 'a', attrs: { t: 'x"<&' }, children: [{ name: 'b', attrs: {}, children: [], text: '' }], text: '1 < 2 & 3' });
  });
});
