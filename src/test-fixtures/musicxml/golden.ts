/**
 * Golden MusicXML fixtures (AD-13), shared by the parser tests here and the
 * renderer-mapping tests of story 6. Each table row is the expected
 * ExpectedNote for part 1 voice 1, in score order.
 */
import type { XmlNode } from '../../core/musicxml/xml-node';

/** Raw fixture text keyed by file name (e.g. `ties.musicxml`). */
export const FIXTURES: Record<string, string> = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>('./*.musicxml', { query: '?raw', import: 'default', eager: true }),
  ).map(([path, text]) => [path.slice(2), text]),
);

/** [noteKey, midi (sounding), startBeat, durationBeat, measureLabel] */
export type GoldenRow = [string, number, number, number, string];

export type Golden = {
  title: string;
  keyFifths: number;
  time: [number, number];
  tempoBpm: number;
  rows: GoldenRow[];
  /** The tempo map as [beat, bpm] points; omitted = one point at `tempoBpm`. */
  tempos?: [number, number][];
};

export const GOLDEN: Record<string, Golden> = {
  // Tie G5 half → G5 quarter merges into one 3-beat note.
  'ties.musicxml': {
    title: 'Ties',
    keyFifths: 0,
    time: [4, 4],
    tempoBpm: 90,
    rows: [
      ['0:0:0', 72, 0, 1, '1'],
      ['0:1:0', 76, 1, 1, '1'],
      ['0:2:0', 79, 2, 3, '1'],
      ['1:1:0', 81, 5, 3, '2'],
    ],
  },
  // Intro | |: A | B(1.) :| C(2.)  →  intro A(p0) B(p0) A(p1) C(p0)
  'repeat-volta.musicxml': {
    title: 'Repeat with volta',
    keyFifths: 2,
    time: [2, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 72, 0, 2, '1'],
      ['1:0:0', 74, 2, 1, '2'],
      ['1:1:0', 76, 3, 1, '2'],
      ['2:0:0', 78, 4, 2, '3'],
      ['1:0:1', 74, 6, 1, '2'],
      ['1:1:1', 76, 7, 1, '2'],
      ['3:0:0', 79, 8, 2, '4'],
    ],
  },
  // A one-beat pickup (measure "0") starts at beat 0; bar 1 starts at beat 1.
  'pickup.musicxml': {
    title: 'pickup',
    keyFifths: 1,
    time: [3, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 74, 0, 1, '0'],
      ['1:0:0', 79, 1, 1, '1'],
      ['1:1:0', 79, 2, 1, '1'],
      ['1:2:0', 81, 3, 1, '1'],
      ['2:0:0', 83, 4, 3, '2'],
    ],
  },
  // Voice 2 and part 2 are ignored; <backup>/<forward> move the cursor.
  'two-voices.musicxml': {
    title: 'two-voices',
    keyFifths: 0,
    time: [4, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 76, 0, 2, '1'],
      ['0:2:0', 74, 2, 2, '1'],
      ['1:2:0', 79, 6, 2, '2'],
    ],
  },
  // Top note of each chord, whatever order the chord is written in.
  'chords.musicxml': {
    title: 'chords',
    keyFifths: 0,
    time: [4, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 79, 0, 1, '1'],
      ['0:1:0', 81, 1, 1, '1'],
    ],
  },
  // Grace notes (single and chorded) and cue notes are skipped; cue notes still take time.
  'grace.musicxml': {
    title: 'grace',
    keyFifths: 0,
    time: [2, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 72, 0, 1, '1'],
      ['1:0:0', 79, 2, 2, '2'],
    ],
  },
  // <divisions> 1 → 4 in bar 2.
  'divisions-change.musicxml': {
    title: 'divisions-change',
    keyFifths: 0,
    time: [4, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 72, 0, 1, '1'],
      ['0:1:0', 74, 1, 1, '1'],
      ['0:2:0', 76, 2, 2, '1'],
      ['1:0:0', 77, 4, 0.5, '2'],
      ['1:0.5:0', 79, 4.5, 0.5, '2'],
      ['1:1:0', 81, 5, 3, '2'],
    ],
  },
  // Sounding = written + chromatic + 12·octave-change (−2, then −12).
  'transpose.musicxml': {
    title: 'transpose',
    keyFifths: -1,
    time: [2, 4],
    tempoBpm: 100,
    rows: [
      ['0:0:0', 72, 0, 1, '1'],
      ['0:1:0', 73, 1, 1, '1'],
      ['1:0:0', 72, 2, 2, '2'],
    ],
  },
  // 4/4, M1 | |: M2 | M3 :| M4 → M1 M2 M3 M2 M3 M4. Marks: sound 90 over ♩=100 at beat 0 (sound wins),
  // half = 50 at M2 beat 2 (via <offset>, inside the held A), sound-only 120 at M3, dotted ♩ = 40 at M4.
  // In play order the 120 carries over the repeat into M2's second pass until its mid-bar 100.
  'tempo-change.musicxml': {
    title: 'Tempo change',
    keyFifths: 0,
    time: [4, 4],
    tempoBpm: 90,
    rows: [
      ['0:0:0', 72, 0, 1, '1'],
      ['0:1:0', 74, 1, 1, '1'],
      ['0:2:0', 76, 2, 1, '1'],
      ['0:3:0', 77, 3, 1, '1'],
      ['1:0:0', 79, 4, 1, '2'],
      ['1:1:0', 81, 5, 2, '2'],
      ['1:3:0', 83, 7, 1, '2'],
      ['2:0:0', 86, 8, 1, '3'],
      ['2:1:0', 88, 9, 1, '3'],
      ['2:2:0', 89, 10, 1, '3'],
      ['2:3:0', 91, 11, 1, '3'],
      ['1:0:1', 79, 12, 1, '2'],
      ['1:1:1', 81, 13, 2, '2'],
      ['1:3:1', 83, 15, 1, '2'],
      ['2:0:1', 86, 16, 1, '3'],
      ['2:1:1', 88, 17, 1, '3'],
      ['2:2:1', 89, 18, 1, '3'],
      ['2:3:1', 91, 19, 1, '3'],
      ['3:0:0', 84, 20, 4, '4'],
    ],
    tempos: [
      [0, 90],
      [6, 100],
      [8, 120],
      [14, 100],
      [16, 120],
      [20, 60],
    ],
  },
};

// ---- A tiny pure XML reader so core tests never need the DOM ------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ENTITIES[e] ?? m;
  });

/** Parses well-formed XML text into an XmlNode tree (test helper; throws on bad input). */
export function xmlToNode(text: string): XmlNode {
  const stack: XmlNode[] = [{ name: '#document', attrs: {}, children: [], text: '' }];
  const token = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  for (const m of text.matchAll(token)) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[2] !== undefined) {
      const done = stack.pop();
      if (!done || done.name !== m[2]) throw new Error(`mismatched </${m[2]}>`);
      done.text = done.text.trim();
    } else if (m[3] !== undefined) {
      const attrs: Record<string, string> = {};
      for (const a of (m[4] ?? '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = decode(a[2] ?? a[3] ?? '');
      const node: XmlNode = { name: m[3], attrs, children: [], text: '' };
      top.children.push(node);
      if (m[5] !== '/') stack.push(node);
    } else if (m[6] !== undefined) top.text += decode(m[6]);
  }
  if (stack.length !== 1) throw new Error('unclosed element');
  const root = stack[0].children[0];
  if (!root) throw new Error('no root element');
  return root;
}
