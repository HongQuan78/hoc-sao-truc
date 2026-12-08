import { describe, expect, it } from 'vitest';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { descendants, parseScore, textAt } from '../../core/musicxml';
import { DEFAULT_SETTINGS, type NamingSettings } from '../../core/schemas';
import trongCom from '../../content/songs/trong-com.json';
import { loadChart } from '../content/fingering';
import { translate, type TFunction } from '../i18n';
import { DIAGRAM_SLOT, labelLines, labelRows, sheetCopy, sheetXml } from './render-copy';

const t: TFunction = (key, params) => translate('vi', key, params);
const chartR = loadChart('D', 6);
if (!chartR.ok) throw new Error('no D chart');
const chart = chartR.value;
const N: NamingSettings = DEFAULT_SETTINGS.naming;

describe('app/sheet labels (CAP-6)', () => {
  it('defaults: the solfège name, then the diagram slot (drawn, never typed)', () => {
    expect(labelLines(74, { naming: N, chart, t })).toEqual(['Rê', DIAGRAM_SLOT]);
    expect(labelLines(76, { naming: N, chart, t })).toEqual(['Mi', DIAGRAM_SLOT]);
    expect(labelLines(76, { naming: N, chart, t }).join('')).not.toMatch(/[●○◐]/);
  });

  it('letter style, octave numbers and flats follow the settings', () => {
    expect(labelLines(70 + 12, { naming: { ...N, style: 'letter', accidentals: 'flat', octaveNumbers: true }, chart, t })[0]).toBe('B♭5');
  });

  it("'off' drops the name line; the diagram toggle drops the diagram line", () => {
    expect(labelLines(74, { naming: { ...N, style: 'off' }, chart, t })).toEqual([DIAGRAM_SLOT]);
    expect(labelLines(74, { naming: { ...N, holeDiagram: false }, chart, t })).toEqual(['Rê']);
    expect(labelLines(74, { naming: { ...N, style: 'off', holeDiagram: false }, chart, t })).toEqual([]);
  });

  it('fingering names come last; a note outside the chart gets "—" on both fingering lines', () => {
    const lines = labelLines(74, { naming: { ...N, fingeringNames: true }, chart, t });
    expect(lines).toHaveLength(3);
    expect(lines[2]).toBe(translate('vi', 'fingering.name.all', { n: 6, closed: '1, 2, 3, 4, 5, 6', half: '' }));
    expect(labelLines(40, { naming: { ...N, fingeringNames: true }, chart, t })).toEqual(['Mi', '—', '—']);
    expect(labelLines(74, { naming: N, chart: null, t })).toEqual(['Rê', '—']);
  });

  it('labelRows: which line holds the name and which the diagram slot', () => {
    expect(labelRows(N)).toEqual({ nameLine: 0, diagramLine: 1 });
    expect(labelRows({ ...N, style: 'off' })).toEqual({ nameLine: null, diagramLine: 0 });
    expect(labelRows({ ...N, holeDiagram: false })).toEqual({ nameLine: 0, diagramLine: null });
  });
});

describe('app/sheet render copy', () => {
  const score = { musicXml: trongCom.musicXml, transpose: 0 };
  const melodyCount = (() => {
    const tree = parseXmlTree(trongCom.musicXml);
    const parsed = tree.ok ? parseScore(tree.value, 'x') : null;
    return parsed?.ok ? new Set(parsed.value.notes.filter((n) => n.passIndex === 0).map((n) => n.noteKey)).size : -1;
  })();

  it('starter song: every melody note gets a name and a diagram, and the stored XML is untouched', () => {
    const before = score.musicXml;
    const r = sheetXml(score, { naming: N, chart, t });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const tree = parseXmlTree(r.value);
    if (!tree.ok) throw new Error('render copy is not XML');
    const labelled = descendants(tree.value, 'note').filter((n) => descendants(n, 'lyric').length > 0);
    expect(labelled).toHaveLength(melodyCount);
    expect(labelled.every((n) => descendants(n, 'lyric').length === 2)).toBe(true);
    expect(textAt(descendants(labelled[0], 'lyric')[0], 'text')).toMatch(/^(Đô|Rê|Mi|Fa|Sol|La|Si)/);
    expect(score.musicXml).toBe(before);
  });

  it('sheetCopy hands out the hole states per drawn note (passless key) for the diagram layer', () => {
    const r = sheetCopy(score, { naming: N, chart, t });
    if (!r.ok) throw new Error('render copy failed');
    const { diagrams, nameLine, diagramLine } = r.value.labels;
    expect([nameLine, diagramLine]).toEqual([0, 1]);
    expect(diagrams.size).toBe(melodyCount);
    const first = diagrams.get('0:0');
    expect(first?.holes).toHaveLength(6);
    expect(first?.label).toMatch(/^Thế bấm: /);
    // A note out of the chart has no diagram, but keeps the row ("—").
    const none = sheetCopy(score, { naming: N, chart: null, t });
    expect(none.ok && none.value.labels.diagrams.size).toBe(0);
    expect(none.ok && none.value.xml.includes('<text>—</text>')).toBe(true);
    // Diagrams off: no slot, no map.
    const off = sheetCopy(score, { naming: { ...N, holeDiagram: false }, chart, t });
    expect(off.ok && off.value.labels.diagrams.size).toBe(0);
    expect(off.ok && off.value.xml.includes(DIAGRAM_SLOT)).toBe(false);
  });

  it('Score.transpose = 2 moves the key signature and the labels', () => {
    const plain = sheetXml(score, { naming: N, chart: null, t });
    const up = sheetXml({ ...score, transpose: 2 }, { naming: N, chart: null, t });
    if (!plain.ok || !up.ok) throw new Error('render copy failed');
    const fifths = (xml: string) => {
      const tree = parseXmlTree(xml);
      return tree.ok ? textAt(descendants(tree.value, 'key')[0], 'fifths') : '';
    };
    expect(fifths(plain.value)).toBe('2');
    expect(fifths(up.value)).toBe('4');
    const firstLabel = (xml: string) => {
      const tree = parseXmlTree(xml);
      return tree.ok ? textAt(descendants(tree.value, 'lyric')[0], 'text') : '';
    };
    expect(firstLabel(up.value)).not.toBe(firstLabel(plain.value));
  });

  it('malformed stored XML is sheet.render, never a throw', () => {
    const r = sheetXml({ musicXml: '<score-partwise><oops', transpose: 0 }, { naming: N, chart, t });
    expect(!r.ok && r.error.code).toBe('sheet.render');
    const notScore = sheetXml({ musicXml: '<html/>', transpose: 0 }, { naming: N, chart, t });
    expect(!notScore.ok && notScore.error.code).toBe('sheet.render');
  });
});
