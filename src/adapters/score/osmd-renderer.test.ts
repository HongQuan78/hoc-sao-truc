import { OpenSheetMusicDisplay, type Note } from 'opensheetmusicdisplay';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRenderCopy, DIAGRAM_SLOT_TEXT, serializeXml } from '../../core/musicxml';
import { FIXTURES, GOLDEN } from '../../test-fixtures/musicxml/golden';
import { BARLINE, createSheetRenderer, engraveSheet, ENGRAVING_RULES, keyOfSourceNote, LYRIC_GAP_PX, LYRIC_SPACING_RULES, lyricSqueeze, nearestBar, passlessKey, SP } from './osmd-renderer';
import { parseXmlTree } from './xml-tree';

const containers: HTMLElement[] = [];

// jsdom has no canvas; OSMD measures lyric text with one while building the graphic model.
beforeEach(() => {
  const fakeContext = { font: '', measureText: (s: string) => ({ width: s.length * 6 }) };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => fakeContext as unknown as CanvasRenderingContext2D,
  );
});

afterEach(() => {
  for (const c of containers.splice(0)) c.remove();
});

function container(): HTMLElement {
  const div = document.createElement('div');
  document.body.appendChild(div);
  containers.push(div);
  return div;
}

/** The render copy the app would load (shift 0, one label line). */
function renderCopy(xml: string): string {
  const tree = parseXmlTree(xml);
  if (!tree.ok) throw new Error('fixture does not parse');
  const copy = buildRenderCopy(tree.value, { shift: 0, labelFor: () => ['x'] });
  if (!copy.ok) throw new Error(copy.error.detail);
  return serializeXml(copy.value);
}

/** OSMD's loaded model (no layout: jsdom has no canvas), as every source note. */
async function loadModel(xml: string): Promise<{ osmd: OpenSheetMusicDisplay; notes: Note[] }> {
  const osmd = new OpenSheetMusicDisplay(container(), { autoResize: false, backend: 'svg', drawTitle: false });
  await osmd.load(xml);
  const notes: Note[] = [];
  for (const measure of osmd.Sheet.SourceMeasures) {
    for (const column of measure.VerticalSourceStaffEntryContainers) {
      for (const staffEntry of column.StaffEntries) {
        for (const entry of staffEntry?.VoiceEntries ?? []) notes.push(...entry.Notes);
      }
    }
  }
  return { osmd, notes };
}

describe('osmd-renderer NoteKey mapping (AD-13)', () => {
  it.each(Object.keys(GOLDEN))('%s: the pass-less keys of the loaded sheet equal the golden rows', async (name) => {
    const { osmd, notes } = await loadModel(renderCopy(FIXTURES[name]));
    const melody = osmd.Sheet.Instruments[0];
    const keys = new Set(notes.map((n) => keyOfSourceNote(n, melody)).filter((k): k is string => k !== null).map(passlessKey));
    const golden = new Set(GOLDEN[name].rows.map(([key]) => passlessKey(key)));
    expect([...keys].sort()).toEqual([...golden].sort());
    osmd.dispose();
  });

  it('a tie continuation maps to its tie start', async () => {
    const { osmd, notes } = await loadModel(renderCopy(FIXTURES['ties.musicxml']));
    const melody = osmd.Sheet.Instruments[0];
    const continuation = notes.find((n) => n.NoteTie && n.NoteTie.StartNote !== n)!;
    expect(continuation.SourceMeasure.measureListIndex).toBe(1);
    expect(keyOfSourceNote(continuation, melody)).toBe('0:2:0');
    osmd.dispose();
  });

  it('lower chord notes map to their chord; rests map to null', async () => {
    const { osmd, notes } = await loadModel(renderCopy(FIXTURES['chords.musicxml']));
    const melody = osmd.Sheet.Instruments[0];
    expect(notes.map((n) => keyOfSourceNote(n, melody))).toEqual(['0:0:0', '0:0:0', '0:0:0', '0:1:0', '0:1:0', null]);
    osmd.dispose();
  });

  it('voice 2, part 2, grace and cue notes map to null', async () => {
    const two = await loadModel(renderCopy(FIXTURES['two-voices.musicxml']));
    const melody = two.osmd.Sheet.Instruments[0];
    for (const n of two.notes) {
      const voice = n.ParentVoiceEntry.ParentVoice;
      if (voice.VoiceId !== 1 || voice.Parent !== melody) expect(keyOfSourceNote(n, melody)).toBeNull();
    }
    const grace = await loadModel(renderCopy(FIXTURES['grace.musicxml']));
    const graceMelody = grace.osmd.Sheet.Instruments[0];
    const skipped = grace.notes.filter((n) => n.IsGraceNote || n.ParentVoiceEntry.IsGrace || n.IsCueNote);
    expect(skipped.length).toBeGreaterThan(0);
    for (const n of skipped) expect(keyOfSourceNote(n, graceMelody)).toBeNull();
  });

  it('repeats: a measure played twice gives its pass-0 key, once per drawn note', async () => {
    const { osmd, notes } = await loadModel(renderCopy(FIXTURES['repeat-volta.musicxml']));
    const keys = notes.map((n) => keyOfSourceNote(n, osmd.Sheet.Instruments[0])).filter(Boolean);
    expect(keys).toEqual(['0:0:0', '1:0:0', '1:1:0', '2:0:0', '3:0:0']);
  });

  it('voice-less notes count as voice 1', async () => {
    const xml = `<score-partwise><part-list><score-part id="P1"/></part-list><part id="P1"><measure number="1">
      <attributes><divisions>1</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration><type>quarter</type></note>
    </measure></part></score-partwise>`;
    const { osmd, notes } = await loadModel(renderCopy(xml));
    expect(notes.map((n) => keyOfSourceNote(n, osmd.Sheet.Instruments[0]))).toEqual(['0:0:0', '0:1:0']);
  });

  it('the injected lyrics reach the melody notes only', async () => {
    const { notes } = await loadModel(renderCopy(FIXTURES['chords.musicxml']));
    const withLyrics = notes.filter((n) => n.ParentVoiceEntry.LyricsEntries.size() > 0).map((n) => n.ParentVoiceEntry);
    expect(new Set(withLyrics).size).toBe(2);
  });
});

describe('osmd-renderer port', () => {
  it('returns sheet.render instead of throwing on malformed XML', async () => {
    const r = await createSheetRenderer(container());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const rendered = await r.value.render('<score-partwise><oops', { staff: '#2B3338', label: '#1F2A30' });
    expect(!rendered.ok && rendered.error.code).toBe('sheet.render');
    expect(r.value.elementFor('0:0:0')).toBeNull();
    r.value.dispose();
    r.value.dispose();
    const after = await r.value.render(renderCopy(FIXTURES['ties.musicxml']), { staff: '#000', label: '#000' });
    expect(after.ok).toBe(false);
  });

  it('keyAt reads a graphical note through its source note', async () => {
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    expect(r.value.keyAt({ sourceNote: undefined as unknown as Note })).toBeNull();
    r.value.dispose();
  });
});

describe('osmd-renderer draw (jsdom, fake canvas)', () => {
  it.each(Object.keys(GOLDEN))('%s: keyAt over the drawn GraphicalNotes equals the golden pass-less keys', async (name) => {
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    expect((await r.value.render(renderCopy(FIXTURES[name]), { staff: '#000', label: '#000' })).ok).toBe(true);
    const notes = r.value.drawnNotes();
    expect(notes.length).toBeGreaterThan(0);
    const drawn = new Set(notes.map((n) => r.value.keyAt(n)).filter((k): k is string => k !== null).map(passlessKey));
    expect([...drawn].sort()).toEqual([...new Set(GOLDEN[name].rows.map(([key]) => passlessKey(key)))].sort());
    r.value.dispose();
  });

  it('renders the copy and finds drawn notes by key, ignoring the pass', async () => {
    const host = container();
    const r = await createSheetRenderer(host);
    if (!r.ok) throw new Error('no renderer');
    const rendered = await r.value.render(renderCopy(FIXTURES['repeat-volta.musicxml']), { staff: '#2B3338', label: '#1F2A30' });
    expect(rendered).toEqual({ ok: true, value: undefined });
    const el = r.value.elementFor('1:0:0');
    expect(el).not.toBeNull();
    expect(r.value.elementFor('1:0:1')).toBe(el);
    expect(r.value.elementFor('9:0:0')).toBeNull();
    // keyAt over the real drawn GraphicalNotes gives the golden pass-less keys.
    const drawn = new Set(r.value.drawnNotes().map((n) => r.value.keyAt(n)).filter((k): k is string => k !== null).map(passlessKey));
    const golden = new Set(GOLDEN['repeat-volta.musicxml'].rows.map(([key]) => passlessKey(key)));
    expect([...drawn].sort()).toEqual([...golden].sort());
    const svg = host.innerHTML;
    expect(svg).toContain('<svg');
    expect(svg.toLowerCase()).toContain('#2b3338');
    expect(svg.toLowerCase()).toContain('#1f2a30');
    expect(svg).not.toContain('Repeat with volta');

    // A redraw replaces the SVG: elementFor must not hand back the detached group.
    expect((await r.value.render(renderCopy(FIXTURES['repeat-volta.musicxml']), { staff: '#000', label: '#000' })).ok).toBe(true);
    const again = r.value.elementFor('1:0:0');
    expect(again).not.toBeNull();
    expect(again!.isConnected).toBe(true);
    r.value.dispose();
    expect(r.value.drawnNotes()).toEqual([]);
  });
});

describe('osmd-renderer hit testing and measures (story 7)', () => {
  const rect = (left: number, top: number, w = 10, h = 10) =>
    ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

  it('noteAtPoint maps a tap to the nearest drawn melody note within the slop, else null', async () => {
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    expect(r.value.noteAtPoint(0, 0)).toBeNull(); // nothing drawn yet
    await r.value.render(renderCopy(FIXTURES['repeat-volta.musicxml']), { staff: '#000', label: '#000' });
    const keys = ['0:0:0', '1:0:0', '1:1:0', '2:0:0', '3:0:0'];
    keys.forEach((k, i) => {
      const el = r.value.elementFor(k)!;
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue(rect(100 + i * 100, 50));
    });
    expect(r.value.noteAtPoint(205, 55)).toBe('1:0:0');
    expect(r.value.noteAtPoint(318, 62)).toBe('1:1:0'); // inside the slop of the 3rd note
    expect(r.value.noteAtPoint(150, 300)).toBeNull(); // blank space
    expect(r.value.noteAtPoint(160, 55)).toBeNull(); // between notes, beyond the slop
    r.value.dispose();
    expect(r.value.noteAtPoint(205, 55)).toBeNull();
  });

  it('measureElementFor returns the drawn measure group of part 1, null out of range', async () => {
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    await r.value.render(renderCopy(FIXTURES['two-voices.musicxml']), { staff: '#000', label: '#000' });
    const m0 = r.value.measureElementFor(0);
    expect(m0).not.toBeNull();
    expect(m0!.contains(r.value.elementFor('0:0:0'))).toBe(true);
    expect(r.value.measureElementFor(1)).not.toBe(m0);
    expect(r.value.measureElementFor(99)).toBeNull();
    r.value.dispose();
    expect(r.value.measureElementFor(0)).toBeNull();
  });
});

describe('osmd-renderer zoom, bars under a point and lyric spacing (story 22)', () => {
  const box = (left: number, top: number, w = 100, h = 60) => ({ left, top, right: left + w, bottom: top + h });

  it('nearestBar: the bar under the point, else the nearest line first, then the nearest bar on it', () => {
    const bars = [
      { measureIndex: 0, line: 'L1', rect: box(0, 0) },
      { measureIndex: 1, line: 'L1', rect: box(100, 0) },
      { measureIndex: 2, line: 'L2', rect: box(0, 200) },
      { measureIndex: 3, line: 'L2', rect: box(100, 210, 100, 40) },
    ];
    expect(nearestBar(bars, 150, 30)).toBe(1);
    expect(nearestBar(bars, 150, 90)).toBe(1); // between lines, nearer line 1
    expect(nearestBar(bars, 20, 180)).toBe(2); // between lines, nearer line 2
    expect(nearestBar(bars, 150, 205)).toBe(3); // line 2 spans 200–260 even where bar 3 starts lower
    expect(nearestBar(bars, 900, 230)).toBe(3); // right of the line: its last bar
    expect(nearestBar([], 0, 0)).toBeNull();
  });

  it('setZoom before a drawing only stores the factor; after one it redraws at that scale', async () => {
    const render = vi.spyOn(OpenSheetMusicDisplay.prototype, 'render');
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    expect(await r.value.setZoom(1.5)).toEqual({ ok: true, value: undefined });
    expect(render).not.toHaveBeenCalled();
    expect(r.value.measureAtPoint(0, 0)).toBeNull(); // nothing drawn yet
    await r.value.render(renderCopy(FIXTURES['repeat-volta.musicxml']), { staff: '#000', label: '#000' });
    expect(render).toHaveBeenCalledTimes(1);
    const zoomOf = () => (render.mock.contexts.at(-1) as OpenSheetMusicDisplay).Zoom;
    expect(zoomOf()).toBe(1.5);
    expect((await r.value.setZoom(0.8)).ok).toBe(true);
    expect(render).toHaveBeenCalledTimes(2);
    expect(zoomOf()).toBe(0.8);
    expect((await r.value.setZoom(0.8)).ok).toBe(true);
    expect(render).toHaveBeenCalledTimes(2); // same factor: no redraw
    expect((await r.value.setZoom(Number.NaN)).ok).toBe(false);
    // The new drawing is what elementFor and measureAtPoint read.
    expect(r.value.elementFor('1:0:0')!.isConnected).toBe(true);
    for (let m = 0; m < 4; m++) {
      vi.spyOn(r.value.measureElementFor(m)!, 'getBoundingClientRect').mockReturnValue(
        { left: m * 100, right: m * 100 + 100, top: m * 100, bottom: m * 100 + 60, width: 100, height: 60, x: m * 100, y: m * 100, toJSON: () => ({}) } as DOMRect,
      );
    }
    expect(r.value.measureAtPoint(250, 230)).toBe(2);
    r.value.dispose();
    expect(r.value.measureAtPoint(250, 30)).toBeNull();
    expect((await r.value.setZoom(1)).ok).toBe(false);
  });

  it('lyricSqueeze: how much wider the spacing must get so neighbouring labels of a line clear', () => {
    const label = (left: number, width: number, top: number) => ({ left, right: left + width, top, bottom: top + 16 });
    // Two lines (names at y 100, diagrams at y 120); names clear, diagrams 60 wide with centres 40 apart.
    const boxes = [label(0, 20, 100), label(40, 20, 100), label(-20, 60, 120), label(20, 60, 120)];
    const fit = lyricSqueeze(boxes);
    expect(fit.factor).toBeCloseTo((60 + LYRIC_GAP_PX) / 40);
    expect(fit.span).toBe(40);
    expect(lyricSqueeze([label(0, 20, 100), label(40, 20, 100)]).factor).toBe(1);
    expect(lyricSqueeze([label(0, 20, 100), label(10, 20, 130)]).factor).toBe(1); // different lines
    expect(lyricSqueeze([])).toEqual({ factor: 1, span: 0 });
  });

  it('a zoom redraw that throws keeps the previous scale, so the same zoom is tried again', async () => {
    const render = vi.spyOn(OpenSheetMusicDisplay.prototype, 'render');
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    await r.value.render(renderCopy(FIXTURES['ties.musicxml']), { staff: '#000', label: '#000' });
    render.mockImplementationOnce(() => {
      throw new Error('boom');
    });
    expect((await r.value.setZoom(1.5)).ok).toBe(false);
    const calls = render.mock.calls.length;
    expect((await r.value.setZoom(1.5)).ok).toBe(true);
    expect(render.mock.calls.length).toBeGreaterThan(calls);
    expect((render.mock.contexts.at(-1) as OpenSheetMusicDisplay).Zoom).toBe(1.5);
    r.value.dispose();
  });

  it('the lyric spacing rules are set before the sheet loads', async () => {
    const r = await createSheetRenderer(container());
    if (!r.ok) throw new Error('no renderer');
    const load = vi.spyOn(OpenSheetMusicDisplay.prototype, 'load');
    await r.value.render(renderCopy(FIXTURES['ties.musicxml']), { staff: '#000', label: '#000' });
    const osmd = load.mock.contexts[0] as OpenSheetMusicDisplay;
    for (const [rule, value] of Object.entries(LYRIC_SPACING_RULES)) expect(osmd.EngravingRules[rule as keyof typeof LYRIC_SPACING_RULES]).toBe(value);
    r.value.dispose();
  });
});

describe('osmd-renderer engraving (story 28)', () => {
  const NS = 'http://www.w3.org/2000/svg';
  const svgOf = (markup: string) => {
    const host = container();
    host.innerHTML = `<svg xmlns="${NS}">${markup}</svg>`;
    return host;
  };

  it('engraveSheet: barlines 0.16sp (a final bar thin + thick), staff lines and stems at their weights and colours', () => {
    const host = svgOf(
      '<g class="osmd-staffline"><g class="vf-measure"><g class="vf-stave" stroke="#000"><path d="M50 105.5L377 105.5"/></g>' +
        '<rect class="vf-stavebarline" x="377" y="105" width="1" height="41"/>' +
        '<path class="vf-stem" stroke-width="1.5" d="M1 1L1 2"/><g class="vf-ledgers"><path d="M0 0L1 0"/></g></g>' +
        '<g class="vf-measure"><g class="vf-stavebarline"><rect x="595" y="105" width="1" height="41"/><rect x="598" y="105" width="3" height="41"/></g></g></g>' +
        '<g class="vf-text osmd-measure-number"><text y="90" font-size="15px">3</text></g>' +
        `<g class="vf-text osmd-lyrics"><text>La</text></g><g class="vf-text osmd-lyrics"><text>${DIAGRAM_SLOT_TEXT}</text></g>`,
    );
    engraveSheet(host, { staff: '#0C0E12', label: '#2A2F38', line: '#5B6271', meta: '#5B6271' });
    const bars = [...host.querySelectorAll('rect')].map((r) => [Number(r.getAttribute('x')), Number(r.getAttribute('width'))]);
    // A plain barline: 1.6 wide, centred where the 1px line was (377.5).
    expect(bars[0]).toEqual([376.7, BARLINE.thin]);
    // The final bar: thick 0.5sp ending where VexFlow's ended (601), a 0.4sp gap, then the thin line.
    expect(bars[2]).toEqual([601 - BARLINE.thick, BARLINE.thick]);
    expect(bars[1][1]).toBe(BARLINE.thin);
    expect(bars[1][0]).toBeCloseTo(601 - BARLINE.thick - BARLINE.gap - BARLINE.thin);
    expect(BARLINE.thin).toBeCloseTo(0.16 * SP);
    const stave = host.querySelector('.vf-stave')!;
    expect([stave.getAttribute('stroke'), stave.getAttribute('stroke-width')]).toEqual(['#5B6271', '1.1']);
    expect(host.querySelector('.vf-stem')!.getAttribute('stroke-width')).toBe('1.3');
    expect(host.querySelector('.vf-ledgers path')!.getAttribute('stroke-width')).toBe('1.1');
    // Bar numbers: staff-meta, 11px, 1.6sp above their system's top line (105.5).
    const number = host.querySelector('.osmd-measure-number text')!;
    expect([number.getAttribute('fill'), number.getAttribute('font-size'), Number(number.getAttribute('y'))]).toEqual(['#5B6271', '11px', 89.5]);
    // The diagram slot is laid out but never shown; labels at weight 500.
    const [name, slot] = [...host.querySelectorAll('.osmd-lyrics text')];
    expect([name.getAttribute('visibility'), name.getAttribute('font-weight')]).toEqual([null, '500']);
    expect(slot.getAttribute('visibility')).toBe('hidden');

    // Idempotent: a second pass leaves the barlines as they are.
    engraveSheet(host, { staff: '#000', label: '#000' });
    expect(Number(host.querySelector('rect')!.getAttribute('width'))).toBe(BARLINE.thin);
  });

  it('a repeat end (thin + thick + dots) keeps its spacing: each line widened about its centre, the dots untouched', () => {
    const host = svgOf(
      '<g class="vf-stavebarline"><rect x="888.257" y="105" width="1" height="41"/><rect x="890.857" y="105" width="3" height="41"/>' +
        '<path d="M886.86 120.95 A2 2 0 0 0 882.86 120.95"/><path d="M886.86 130.95 A2 2 0 0 0 882.86 130.95"/></g>',
    );
    engraveSheet(host, { staff: '#000', label: '#000' });
    const [thin, thick] = [...host.querySelectorAll('rect')].map((r) => [Number(r.getAttribute('x')), Number(r.getAttribute('width'))]);
    expect(thin[1]).toBe(BARLINE.thin);
    expect(thin[0]).toBeCloseTo(888.757 - BARLINE.thin / 2);
    expect(thick).toEqual([892.357 - BARLINE.thick / 2, BARLINE.thick]);
    // The dots (right edge 886.86 + stroke) stay clear of the thin line.
    expect(thin[0]).toBeGreaterThan(886.86 + 0.3);
    expect(host.querySelector('path')!.getAttribute('d')).toBe('M886.86 120.95 A2 2 0 0 0 882.86 120.95');
  });

  it('a real multi-system drawing: each bar number sits 1.6sp above its system top line, in the meta colour', async () => {
    const note = '<note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type></note>';
    const bars = Array.from({ length: 40 }, (_, i) =>
      `<measure number="${i + 1}">${i === 0 ? '<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' : ''}${note.repeat(4)}</measure>`,
    ).join('');
    const xml = `<score-partwise><part-list><score-part id="P1"><part-name>Sáo</part-name></score-part></part-list><part id="P1">${bars}</part></score-partwise>`;
    const host = container();
    const r = await createSheetRenderer(host);
    if (!r.ok) throw new Error('no renderer');
    await r.value.render(renderCopy(xml), { staff: '#0C0E12', label: '#2A2F38', line: '#5B6271', meta: '#6A7180' });
    const numbers = [...host.querySelectorAll('.osmd-measure-number text')];
    expect(numbers.length).toBeGreaterThan(1); // more than one system
    for (const text of numbers) {
      const band = r.value.staffBandFor(Number(text.textContent) - 1);
      expect(band, `bar ${text.textContent}`).not.toBeNull();
      // jsdom has no layout: the band is in SVG units (scale 1, origin 0).
      expect(Number(text.getAttribute('y'))).toBeCloseTo(band!.top - 1.6 * SP);
      expect(text.getAttribute('fill')).toBe('#6A7180');
    }
    r.value.dispose();
  });

  it('a real drawing: every barline rewritten, eighths beamed, the engraving rules set before load', async () => {
    const host = container();
    const load = vi.spyOn(OpenSheetMusicDisplay.prototype, 'load');
    const r = await createSheetRenderer(host);
    if (!r.ok) throw new Error('no renderer');
    await r.value.render(renderCopy(FIXTURES['repeat-volta.musicxml']), { staff: '#0C0E12', label: '#2A2F38', line: '#5B6271' });
    const osmd = load.mock.contexts[0] as OpenSheetMusicDisplay;
    for (const [rule, value] of Object.entries(ENGRAVING_RULES)) expect(osmd.EngravingRules[rule as keyof typeof ENGRAVING_RULES], rule).toBe(value);
    const widths = [...host.querySelectorAll('rect.vf-stavebarline, g.vf-stavebarline > rect')].map((x) => Number(x.getAttribute('width')));
    expect(widths.length).toBeGreaterThan(0);
    expect(widths.every((w) => w === BARLINE.thin || w === BARLINE.thick)).toBe(true);
    expect([...host.querySelectorAll('g.vf-stave')].every((g) => g.getAttribute('stroke') === '#5B6271')).toBe(true);
    r.value.dispose();
  });

  it('labelsFor hands back the label nodes under a note, line 1 first; staffSpace is 10 × zoom before layout', async () => {
    const host = container();
    const r = await createSheetRenderer(host);
    if (!r.ok) throw new Error('no renderer');
    expect(r.value.staffSpace()).toBe(SP);
    expect(r.value.staffBandFor(0)).toBeNull(); // nothing drawn yet
    const tree = parseXmlTree(FIXTURES['repeat-volta.musicxml']);
    if (!tree.ok) throw new Error('fixture');
    const copy = buildRenderCopy(tree.value, { shift: 0, labelFor: () => ['Rê', DIAGRAM_SLOT_TEXT] });
    if (!copy.ok) throw new Error('copy');
    await r.value.render(serializeXml(copy.value), { staff: '#000', label: '#000' });
    const labels = r.value.labelsFor('1:0:0');
    expect(labels.map((l) => l.textContent)).toEqual(['Rê', DIAGRAM_SLOT_TEXT]);
    expect(labels[1].getAttribute('visibility')).toBe('hidden');
    expect(r.value.labelsFor('9:0:0')).toEqual([]);
    expect(r.value.headFor('1:0:0')).not.toBeNull();
    const band = r.value.staffBandFor(1);
    expect(band).not.toBeNull();
    expect(band!.top).toBeLessThan(band!.bottom);
    // Five lines: four staff spaces from the top line to the bottom one.
    expect(band!.bottom - band!.top).toBeCloseTo(4 * r.value.staffSpace());
    expect(band!.labelsBottom).toBeGreaterThanOrEqual(band!.bottom);
    expect(r.value.staffBandFor(99)).toBeNull();
    r.value.dispose();
    expect(r.value.labelsFor('1:0:0')).toEqual([]);
  });
});
