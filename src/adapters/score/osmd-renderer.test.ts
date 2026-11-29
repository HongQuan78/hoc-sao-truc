import { OpenSheetMusicDisplay, type Note } from 'opensheetmusicdisplay';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildRenderCopy, serializeXml } from '../../core/musicxml';
import { FIXTURES, GOLDEN } from '../../test-fixtures/musicxml/golden';
import { createSheetRenderer, keyOfSourceNote, passlessKey } from './osmd-renderer';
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
