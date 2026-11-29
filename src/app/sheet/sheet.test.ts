import { describe, expect, it } from 'vitest';
import { parseXmlTree } from '../../adapters/score/xml-tree';
import { fingeringFor } from '../../core/music';
import { descendants, parseScore, textAt } from '../../core/musicxml';
import { DEFAULT_SETTINGS, type NamingSettings } from '../../core/schemas';
import trongCom from '../../content/songs/trong-com.json';
import { loadChart } from '../content/fingering';
import { translate, type TFunction } from '../i18n';
import { holeGlyphs, labelLines, sheetXml } from './render-copy';

const t: TFunction = (key, params) => translate('vi', key, params);
const chartR = loadChart('D', 6);
if (!chartR.ok) throw new Error('no D chart');
const chart = chartR.value;
const N: NamingSettings = DEFAULT_SETTINGS.naming;

describe('app/sheet labels (CAP-6)', () => {
  it('defaults: the solfège name, then the hole diagram with hole 1 first', () => {
    expect(labelLines(74, { naming: N, chart, t })).toEqual(['Rê', '●●●●●●']);
    const entry = fingeringFor(76, chart)!;
    expect(labelLines(76, { naming: N, chart, t })).toEqual(['Mi', holeGlyphs(entry.holes, t)]);
    expect(holeGlyphs(['closed', 'open', 'half'], t)).toBe('●○◐');
  });

  it('letter style, octave numbers and flats follow the settings', () => {
    expect(labelLines(70 + 12, { naming: { ...N, style: 'letter', accidentals: 'flat', octaveNumbers: true }, chart, t })[0]).toBe('B♭5');
  });

  it("'off' drops the name line; the diagram toggle drops the diagram line", () => {
    expect(labelLines(74, { naming: { ...N, style: 'off' }, chart, t })).toEqual(['●●●●●●']);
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
