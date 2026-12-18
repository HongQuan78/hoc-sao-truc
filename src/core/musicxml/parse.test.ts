import { describe, expect, it } from 'vitest';
import { FIXTURES, GOLDEN, xmlToNode } from '../../test-fixtures/musicxml/golden';
import { checkRange, suggestTranspose } from '../music';
import { validateExpectedNote } from '../schemas';
import {
  keepOnlyPart,
  listParts,
  measureTimeline,
  noteKeyOf,
  parseScore,
  PARSER_VERSION,
  tempoMap,
  toExpectedNotes,
  transposeNotes,
} from './parse';
import { serializeXml } from './render-copy';
import { el } from './xml-node';

const parse = (text: string, fileName = 'x.musicxml') => parseScore(xmlToNode(text), fileName);

/** A score-partwise with one part and the given measure bodies. */
const score = (...measures: string[]) => `<?xml version="1.0"?>
<score-partwise version="4.0"><part-list><score-part id="P1"/></part-list><part id="P1">${measures
  .map((m, i) => `<measure number="${i + 1}">${m}</measure>`)
  .join('')}</part></score-partwise>`;

const ATTR = '<attributes><divisions>1</divisions><time><beats>2</beats><beat-type>4</beat-type></time></attributes>';
const q = (step: string, octave = 5, extra = '') =>
  `<note><pitch><step>${step}</step><octave>${octave}</octave></pitch><duration>1</duration><voice>1</voice>${extra}</note>`;

describe('core/musicxml golden fixtures (AD-13)', () => {
  it('has a golden table for every fixture file', () => {
    expect(Object.keys(FIXTURES).sort()).toEqual(Object.keys(GOLDEN).sort());
  });

  it.each(Object.keys(GOLDEN))('%s', (file) => {
    const golden = GOLDEN[file];
    const r = parse(FIXTURES[file], file);
    expect(r.ok, r.ok ? '' : r.error.detail).toBe(true);
    if (!r.ok) return;
    const { meta, notes } = r.value;
    expect(notes.map((n) => [n.noteKey, n.midi, n.startBeat, n.durationBeat, n.measureLabel])).toEqual(golden.rows);
    for (const n of notes) {
      expect(n.noteKey).toBe(noteKeyOf(n.measureIndex, n.beatInMeasure, n.passIndex));
    }
    expect(meta.title).toBe(golden.title);
    expect(meta.keyFifths).toBe(golden.keyFifths);
    expect([meta.timeSignature.beats, meta.timeSignature.beatType]).toEqual(golden.time);
    expect(meta.tempoBpm).toBe(golden.tempoBpm);
    expect(meta.noteCount).toBe(golden.rows.length);
    expect(meta.lowestMidi).toBe(Math.min(...golden.rows.map((row) => row[1])));
    expect(meta.highestMidi).toBe(Math.max(...golden.rows.map((row) => row[1])));
    const map = tempoMap(xmlToNode(FIXTURES[file]));
    expect(map.ok && map.value.map((p) => [p.beat, p.bpm])).toEqual(golden.tempos ?? [[0, golden.tempoBpm]]);
  });

  it('volta unroll counts visits per measure as passIndex', () => {
    const r = parse(FIXTURES['repeat-volta.musicxml']);
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => `${n.measureLabel}/${n.passIndex}`)).toEqual(['1/0', '2/0', '2/0', '3/0', '2/1', '2/1', '4/0']);
  });
});

describe('core/musicxml parse rules', () => {
  it('unrolls a plain repeat with times="3" from the start when there is no forward repeat', () => {
    const r = parse(score(ATTR + q('C') + q('D'), q('E') + '<barline location="right"><repeat direction="backward" times="3"/></barline>', q('G')));
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => n.noteKey)).toEqual([
      '0:0:0', '0:1:0', '1:0:0',
      '0:0:1', '0:1:1', '1:0:1',
      '0:0:2', '0:1:2', '1:0:2',
      '2:0:0',
    ]);
    expect(r.value.notes.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('a volta for passes "1,2" plays twice before ending 3', () => {
    const r = parse(
      score(
        ATTR + '<barline location="left"><repeat direction="forward"/></barline>' + q('C'),
        '<barline location="left"><ending number="1, 2" type="start"/></barline>' + q('D') +
          '<barline location="right"><ending number="1, 2" type="stop"/><repeat direction="backward" times="3"/></barline>',
        '<barline location="left"><ending number="3" type="start"/></barline>' + q('E') +
          '<barline location="right"><ending number="3" type="stop"/></barline>',
      ),
    );
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => `${n.measureLabel}/${n.passIndex}`)).toEqual(['1/0', '2/0', '1/1', '2/1', '1/2', '3/0']);
  });

  it('a later repeat without a forward barline starts after the closed volta: |: A | B(1.) :| C(2.) | D | E :|', () => {
    const r = parse(
      score(
        ATTR + '<barline location="left"><repeat direction="forward"/></barline>' + q('C'),
        '<barline location="left"><ending number="1" type="start"/></barline>' + q('D') +
          '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>',
        '<barline location="left"><ending number="2" type="start"/></barline>' + q('E') +
          '<barline location="right"><ending number="2" type="discontinue"/></barline>',
        q('F'),
        q('G') + '<barline location="right"><repeat direction="backward"/></barline>',
      ),
    );
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => `${n.measureLabel}/${n.passIndex}`)).toEqual([
      '1/0', '2/0', '1/1', '3/0', '4/0', '5/0', '4/1', '5/1',
    ]);
  });

  it('voice-less notes overlapping after <backup> share one NoteKey: the top note wins', () => {
    const note = (step: string, d: number) =>
      `<note><pitch><step>${step}</step><octave>5</octave></pitch><duration>${d}</duration></note>`;
    const r = parse(score(ATTR + note('C', 2) + '<backup><duration>2</duration></backup>' + note('E', 1) + note('D', 1)));
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => [n.noteKey, n.midi])).toEqual([['0:0:0', 76], ['0:1:0', 74]]);
    expect(new Set(r.value.notes.map((n) => n.noteKey)).size).toBe(r.value.notes.length);
  });

  it('a negative <duration> counts as 0', () => {
    const r = parse(
      score(ATTR + '<note><pitch><step>C</step><octave>5</octave></pitch><duration>-3</duration><voice>1</voice></note>' + q('D')),
    );
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => [n.noteKey, n.midi, n.startBeat])).toEqual([['0:0:0', 74, 0]]);
  });

  it('a tie into a new note of another pitch does not merge', () => {
    const r = parse(score(ATTR + q('C') + q('C', 5, '<tie type="start"/>'), q('D', 5, '<tie type="stop"/>') + q('D')));
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => [n.midi, n.durationBeat])).toEqual([[72, 1], [72, 1], [74, 1], [74, 1]]);
  });

  it('a tie chain (start, continue, stop) merges into the first note', () => {
    const tie = (t: string) => `<notations><tied type="${t}"/></notations>`;
    const r = parse(score(ATTR + q('C') + q('D', 5, tie('start')), q('D', 5, tie('continue')) + q('D', 5, tie('stop'))));
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.notes.map((n) => [n.noteKey, n.durationBeat])).toEqual([['0:0:0', 1], ['0:1:0', 3]]);
  });

  it('title falls back from work-title to movement-title to the file name', () => {
    const work = parse(FIXTURES['ties.musicxml']);
    expect(work.ok && work.value.meta.title).toBe('Ties');
    const movement = parse(FIXTURES['repeat-volta.musicxml']);
    expect(movement.ok && movement.value.meta.title).toBe('Repeat with volta');
    const r = parse(score(ATTR + q('C')), 'Lý cây đa.final.musicxml');
    expect(r.ok && r.value.meta.title).toBe('Lý cây đa.final');
  });

  it('defaults: tempo 100, 4/4, key 0 when the first <attributes> has none', () => {
    const r = parse(score('<attributes><divisions>1</divisions></attributes>' + q('C')));
    if (!r.ok) throw new Error('parse failed');
    expect(r.value.meta).toMatchObject({ tempoBpm: 100, timeSignature: { beats: 4, beatType: 4 }, keyFifths: 0 });
  });

  it('timewise or non-score roots are import.badFile', () => {
    const timewise = parseScore(el('score-timewise', {}, [el('part-list'), el('measure')]), 'x.xml');
    expect(!timewise.ok && timewise.error.code).toBe('import.badFile');
    const html = parseScore(el('html'), 'x.xml');
    expect(!html.ok && html.error.code).toBe('import.badFile');
    const empty = parseScore(el('score-partwise', {}, [el('part-list')]), 'x.xml');
    expect(!empty.ok && empty.error.code).toBe('import.badFile');
  });

  it('only rests (or only voice 2) in part 1 is import.noMelody', () => {
    const rests = parse(score(ATTR + '<note><rest/><duration>2</duration><voice>1</voice></note>'));
    expect(!rests.ok && rests.error.code).toBe('import.noMelody');
    const voice2 = parse(score(ATTR + '<note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><voice>2</voice></note>'));
    expect(!voice2.ok && voice2.error.code).toBe('import.noMelody');
  });

  it('a note without <voice> counts as voice 1', () => {
    const r = parse(score(ATTR + '<note><pitch><step>B</step><alter>-1</alter><octave>4</octave></pitch><duration>2</duration></note>'));
    expect(r.ok && r.value.notes.map((n) => n.midi)).toEqual([70]);
  });
});

describe('core/musicxml transpose + cache rows (AD-5)', () => {
  it('transposeNotes moves midi only and toExpectedNotes binds the cache key', () => {
    const r = parse(FIXTURES['pickup.musicxml']);
    if (!r.ok) throw new Error('parse failed');
    const up = transposeNotes(r.value.notes, 2);
    expect(up.map((n) => n.midi)).toEqual(r.value.notes.map((n) => n.midi + 2));
    expect(up.map((n) => n.noteKey)).toEqual(r.value.notes.map((n) => n.noteKey));
    const rows = toExpectedNotes('s1', 1, -3, r.value.notes);
    expect(rows[0]).toMatchObject({ scoreId: 's1', revision: 1, transpose: -3, parserVersion: PARSER_VERSION, midi: 71 });
    for (const row of rows) expect(validateExpectedNote(row).ok).toBe(true);
    expect(PARSER_VERSION).toBe(1);
  });
});

describe('core/music range check (CAP-5)', () => {
  const range = { low: 74, high: 98 };
  const notes = (...midis: number[]) => midis.map((midi, i) => ({ midi, measureLabel: String(i + 1) }));

  it('lists out-of-range notes with a direction and counts', () => {
    const r = checkRange(notes(72, 74, 99, 80), range);
    expect(r.outOfRange.map((o) => [o.note.midi, o.direction])).toEqual([[72, 'low'], [99, 'high']]);
    expect([r.low, r.high]).toEqual([1, 1]);
  });

  it('suggests the smallest shift that fits, ties going up', () => {
    expect(suggestTranspose(notes(74, 90), range)).toBe(0);
    expect(suggestTranspose(notes(72, 80), range)).toBe(2);
    expect(suggestTranspose(notes(80, 100), range)).toBe(-2);
    expect(suggestTranspose(notes(71, 95), { low: 72, high: 96 })).toBe(1);
    expect(suggestTranspose(notes(73, 97), { low: 74, high: 98 })).toBe(1);
    expect(suggestTranspose(notes(75, 99), { low: 74, high: 98 })).toBe(-1);
  });

  it('returns null when no shift in −12..+12 fits', () => {
    expect(suggestTranspose(notes(60, 100), range)).toBeNull();
    expect(suggestTranspose(notes(50, 55), range)).toBeNull();
  });

  it('after accepting the suggestion every note is in range', () => {
    const ns = notes(72, 73, 90);
    const k = suggestTranspose(ns, range)!;
    expect(checkRange(ns.map((n) => ({ ...n, midi: n.midi + k })), range).outOfRange).toEqual([]);
  });
});

describe('core/musicxml measure timeline (story 7)', () => {
  const timeline = (text: string) => {
    const r = measureTimeline(xmlToNode(text));
    if (!r.ok) throw new Error(r.error.detail);
    return r.value;
  };

  it.each(Object.keys(GOLDEN))('%s: every golden note sits in its unrolled bar at bar start + beatInMeasure', (file) => {
    const bars = timeline(FIXTURES[file]);
    const notes = parse(FIXTURES[file], file);
    if (!notes.ok) throw new Error('fixture does not parse');
    // Bars are contiguous on the beat axis.
    bars.forEach((b, i) => {
      if (i > 0) expect(b.startBeat).toBeCloseTo(bars[i - 1].startBeat + bars[i - 1].lengthBeat, 6);
    });
    for (const n of notes.value.notes) {
      const bar = bars.find((b) => b.measureIndex === n.measureIndex && b.passIndex === n.passIndex);
      expect(bar, n.noteKey).toBeDefined();
      expect(bar!.measureLabel).toBe(n.measureLabel);
      expect(n.startBeat).toBeCloseTo(bar!.startBeat + n.beatInMeasure, 6);
      expect(n.startBeat + n.durationBeat).toBeLessThanOrEqual(bars.at(-1)!.startBeat + bars.at(-1)!.lengthBeat + 1e-6);
    }
    expect(bars[0]).toMatchObject({ beats: GOLDEN[file].time[0], beatType: GOLDEN[file].time[1] });
  });

  it('repeat with volta: intro A B A C, with passes', () => {
    const bars = timeline(FIXTURES['repeat-volta.musicxml']);
    expect(bars.map((b) => [b.measureIndex, b.passIndex, b.startBeat, b.lengthBeat, b.measureLabel])).toEqual([
      [0, 0, 0, 2, '1'],
      [1, 0, 2, 2, '2'],
      [2, 0, 4, 2, '3'],
      [1, 1, 6, 2, '2'],
      [3, 0, 8, 2, '4'],
    ]);
  });

  it('pickup: a one-beat bar "0" in 3/4, then full bars', () => {
    const bars = timeline(FIXTURES['pickup.musicxml']);
    expect(bars.map((b) => [b.measureLabel, b.startBeat, b.lengthBeat, b.beats, b.beatType])).toEqual([
      ['0', 0, 1, 3, 4],
      ['1', 1, 3, 3, 4],
      ['2', 4, 3, 3, 4],
    ]);
  });

  it('follows time-signature changes bar by bar', () => {
    const bars = timeline(
      score(ATTR + q('C') + q('D'), '<attributes><time><beats>3</beats><beat-type>8</beat-type></time></attributes><note><pitch><step>E</step><octave>5</octave></pitch><duration>1</duration></note><note><rest/><duration>1</duration></note>'),
    );
    expect(bars.map((b) => [b.beats, b.beatType, b.lengthBeat])).toEqual([
      [2, 4, 2],
      [3, 8, 2],
    ]);
  });

  it('fails like parseScore on a non-score root', () => {
    const r = measureTimeline(xmlToNode('<score-timewise/>'));
    expect(!r.ok && r.error.code).toBe('import.badFile');
  });
});

describe('core/musicxml tempo map (story 21)', () => {
  const map = (text: string) => {
    const r = tempoMap(xmlToNode(text));
    if (!r.ok) throw new Error(r.error.detail);
    return r.value.map((p) => [p.beat, p.bpm]);
  };
  /** A 2/4 bar of two quarters with `marks` written before the notes. */
  const bar = (marks = '', first = false) => (first ? ATTR : '') + marks + q('C') + q('D');
  const sound = (bpm: number | string) => `<direction><sound tempo="${bpm}"/></direction>`;
  const metro = (unit: string, perMinute: string, extra = '') =>
    `<direction><direction-type><metronome>${unit}${extra}<per-minute>${perMinute}</per-minute></metronome></direction-type></direction>`;
  const unit = (u: string, dots = 0) => `<beat-unit>${u}</beat-unit>` + '<beat-unit-dot/>'.repeat(dots);

  it('no marks: one point at beat 0, 100 bpm', () => {
    expect(map(score(bar('', true), bar()))).toEqual([[0, 100]]);
  });

  it('a late first mark also covers the beats before it; meta.tempoBpm is that bpm', () => {
    const text = score(bar('', true), bar(), bar(sound(72)));
    expect(map(text)).toEqual([[0, 72]]);
    const r = parse(text);
    expect(r.ok && r.value.meta.tempoBpm).toBe(72);
  });

  it.each([
    [unit('half'), '40', 80],
    [unit('eighth'), '120', 60],
    [unit('quarter', 1), '40', 60],
    [unit('quarter', 2), '40', 70],
    [unit('half', 1), '30', 90],
    [unit('quarter'), 'c. 120', 120],
    [unit('quarter'), '96-104', 96],
  ])('metronome %s = %s → quarter %i', (u, perMinute, bpm) => {
    expect(map(score(bar('', true), bar(metro(u, perMinute))))).toEqual([[0, bpm]]);
  });

  it.each([
    ['unparseable', metro(unit('quarter'), 'fast')],
    ['non-positive', metro(unit('quarter'), '0')],
    ['metric modulation', metro(unit('quarter') + unit('eighth'), '60')],
    ['too slow', metro(unit('quarter'), '19')],
    ['too fast', metro(unit('quarter'), '401')],
    ['unknown unit', metro(unit('crotchet'), '90')],
    ['sound too fast', sound(500)],
    ['sound not a number', sound('x')],
  ])('an invalid mark (%s) is ignored', (_, mark) => {
    expect(map(score(bar(sound(80), true), bar(mark)))).toEqual([[0, 80]]);
  });

  it('sound and metronome in one direction: the sound value plays', () => {
    const both = '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>100</per-minute></metronome></direction-type><sound tempo="90"/></direction>';
    expect(map(score(bar(both, true)))).toEqual([[0, 90]]);
  });

  it('mid-bar: bar start + cursor (+ offset), clamped into the bar', () => {
    // After one quarter in bar 2 (beat 2): beat 3.
    expect(map(score(bar(sound(60), true), q('C') + sound(90) + q('D')))).toEqual([[0, 60], [3, 90]]);
    // A direction's <offset> moves playback only with sound="yes"; a <sound>'s own offset always does.
    const offset = (attr: string) => `<direction><direction-type><words>Allegro</words></direction-type><sound tempo="90"/><offset${attr}>1</offset></direction>`;
    expect(map(score(bar(sound(60), true), offset(' sound="yes"') + q('C') + q('D')))).toEqual([[0, 60], [3, 90]]);
    expect(map(score(bar(sound(60), true), offset('') + q('C') + q('D')))).toEqual([[0, 60], [2, 90]]);
    expect(map(score(bar(sound(60), true), offset(' sound="no"') + q('C') + q('D')))).toEqual([[0, 60], [2, 90]]);
    const metroOffset = (attr: string) => metro(unit('quarter'), '90').replace('</direction>', `<offset${attr}>1</offset></direction>`);
    expect(map(score(bar(sound(60), true), metroOffset(' sound="yes"') + q('C') + q('D')))).toEqual([[0, 60], [3, 90]]);
    expect(map(score(bar(sound(60), true), metroOffset('') + q('C') + q('D')))).toEqual([[0, 60], [2, 90]]);
    expect(map(score(bar(sound(60), true), '<direction><sound tempo="90"><offset>1</offset></sound></direction>' + q('C') + q('D')))).toEqual([[0, 60], [3, 90]]);
    expect(map(score(bar(sound(60), true), '<sound tempo="90"><offset>1</offset></sound>' + q('C') + q('D')))).toEqual([[0, 60], [3, 90]]);
    const past = '<direction><sound tempo="90"/><offset sound="yes">9</offset></direction>';
    expect(map(score(bar(sound(60), true), past + q('C') + q('D'), bar()))).toEqual([[0, 60], [4, 90]]);
  });

  it('repeats: a mark is emitted on every pass and carries on in play order', () => {
    const text = score(
      bar(sound(60), true),
      bar(sound(90)),
      bar(sound(120)) + '<barline location="right"><repeat direction="backward"/></barline>',
    );
    // 1 2 3 1 2 3 (no forward repeat: from the start).
    expect(map(text)).toEqual([[0, 60], [2, 90], [4, 120], [6, 60], [8, 90], [10, 120]]);
  });

  it('duplicates: the same bpm again is dropped; at one beat the later mark wins, part 1 before other parts', () => {
    expect(map(score(bar(sound(80), true), bar(sound(80))))).toEqual([[0, 80]]);
    expect(map(score(bar(sound(80) + sound(96), true)))).toEqual([[0, 96]]);
    const twoParts = `<score-partwise><part-list><score-part id="P1"/><score-part id="P2"/></part-list>
      <part id="P1"><measure number="1">${bar(sound(80), true)}</measure><measure number="2">${bar()}</measure></part>
      <part id="P2"><measure number="1">${ATTR}${sound(70)}<note><rest/><duration>2</duration></note></measure>
        <measure number="2"><note><rest/><duration>1</duration></note>${sound(110)}<note><rest/><duration>1</duration></note></measure></part>
    </score-partwise>`;
    expect(map(twoParts)).toEqual([[0, 70], [3, 110]]);
  });

  it("marks in another part use that part's divisions", () => {
    const withPart1Mark = (mark: string) => `<score-partwise><part-list><score-part id="P1"/><score-part id="P2"/></part-list>
      <part id="P1"><measure number="1">${bar(mark, true)}</measure></part>
      <part id="P2"><measure number="1"><attributes><divisions>4</divisions></attributes><note><rest/><duration>4</duration></note>${sound(132)}<note><rest/><duration>4</duration></note></measure></part>
    </score-partwise>`;
    // Part 2's mark after 4 of its divisions (4 per quarter) sits at beat 1.
    expect(map(withPart1Mark(''))).toEqual([[0, 132]]);
    expect(map(withPart1Mark(sound(66)))).toEqual([[0, 66], [1, 132]]);
  });

  it('a non-score root fails like parseScore', () => {
    const r = tempoMap(xmlToNode('<score-timewise/>'));
    expect(!r.ok && r.error.code).toBe('import.badFile');
  });
});

describe('core/musicxml parts (story 27)', () => {
  const two = () => xmlToNode(FIXTURES['two-voices.musicxml']);
  const midis = (r: ReturnType<typeof parseScore>) => (r.ok ? r.value.notes.map((n) => n.midi) : r.error.code);

  /** Three parts: P1 (named, rests only), P2 (named, notes, tempo 80 in bar 1), P3 (no name, notes). */
  const THREE = `<score-partwise><work><work-title>Ba bè</work-title></work><part-list>
    <part-group type="start" number="1"/>
    <score-part id="P1"><part-name>Piano</part-name></score-part>
    <score-part id="P2"><part-name>Sáo</part-name></score-part>
    <part-group type="stop" number="1"/>
    <score-part id="P3"/>
  </part-list>
  <part id="P1"><measure number="1"><attributes><divisions>2</divisions></attributes><direction><sound tempo="72"/></direction><note><rest/><duration>4</duration></note>
    <direction><offset sound="yes">0</offset><sound tempo="120"/></direction><note><rest/><duration>4</duration></note></measure>
    <measure number="2"><note><rest/><duration>8</duration></note></measure></part>
  <part id="P2"><measure number="1">${ATTR.replace('<beats>2</beats>', '<beats>4</beats>')}${q('D')}${q('E')}${q('F')}${q('G')}</measure>
    <measure number="2">${q('A')}${q('B')}<note><pitch><step>C</step><octave>6</octave></pitch><duration>2</duration><voice>1</voice></note></measure></part>
  <part id="P3"><measure number="1"><attributes><divisions>1</divisions></attributes><note><pitch><step>C</step><octave>3</octave></pitch><duration>4</duration></note></measure></part>
</score-partwise>`;

  it('listParts: the parts with voice-1 notes, in part-list order, with their names', () => {
    expect(listParts(two())).toEqual([
      { id: 'P1', name: 'Flute' },
      { id: 'P2', name: 'Bass' },
    ]);
    expect(listParts(xmlToNode(THREE))).toEqual([
      { id: 'P2', name: 'Sáo' },
      { id: 'P3', name: '' },
    ]);
    expect(listParts(xmlToNode(score(ATTR + q('C'))))).toEqual([{ id: 'P1', name: '' }]);
    expect(listParts(xmlToNode('<score-timewise/>'))).toEqual([]);
  });

  it('parseScore with a partId reads that part (voice 1, top of a chord); the default stays part 1', () => {
    expect(midis(parseScore(two(), 'x'))).toEqual([76, 74, 79]);
    expect(midis(parseScore(two(), 'x', 'P1'))).toEqual([76, 74, 79]);
    expect(midis(parseScore(two(), 'x', 'P2'))).toEqual([48]);
    const three = xmlToNode(THREE);
    expect(midis(parseScore(three, 'x'))).toBe('import.noMelody');
    expect(midis(parseScore(three, 'x', 'P2'))).toEqual([74, 76, 77, 79, 81, 83, 84]);
    expect(midis(parseScore(three, 'x', 'P9'))).toBe('import.badFile');
    // Tempo marks still come from every part (the chosen one first).
    const p2 = parseScore(three, 'x', 'P2');
    expect(p2.ok && p2.value.meta.tempoBpm).toBe(72);
    expect(tempoMap(three, 'P2')).toEqual({ ok: true, value: [{ beat: 0, bpm: 72 }, { beat: 2, bpm: 120 }] });
  });

  it('keepOnlyPart: one part left, same id and name, re-parses to the same notes and tempo map', () => {
    for (const [text, id] of [
      [FIXTURES['two-voices.musicxml'], 'P1'],
      [FIXTURES['two-voices.musicxml'], 'P2'],
      [THREE, 'P2'],
      [THREE, 'P3'],
    ] as const) {
      const root = xmlToNode(text);
      const kept = keepOnlyPart(root, id);
      expect(kept.ok).toBe(true);
      if (!kept.ok) continue;
      // Through the serializer and back, as it is stored.
      const stored = xmlToNode(serializeXml(kept.value));
      const parts = stored.children.filter((c) => c.name === 'part');
      expect(parts.map((p) => p.attrs.id)).toEqual([id]);
      const list = stored.children.find((c) => c.name === 'part-list')!;
      expect(list.children.map((c) => c.name)).toEqual(['score-part']);
      expect(list.children[0].attrs.id).toBe(id);
      expect(listParts(stored).map((p) => p.id)).toEqual([id]);
      const before = parseScore(root, 'x', id);
      const after = parseScore(stored, 'x');
      expect(after).toEqual(before);
      expect(tempoMap(stored)).toEqual(tempoMap(root, id));
    }
    // The input is not modified.
    const root = two();
    const copy = JSON.stringify(root);
    keepOnlyPart(root, 'P2');
    expect(JSON.stringify(root)).toBe(copy);
  });

  it('keepOnlyPart keeps the melody part\'s own mark winning order at the same beat as tempoMap', () => {
    const sound = (bpm: number) => `<direction><sound tempo="${bpm}"/></direction>`;
    const text = `<score-partwise><part-list><score-part id="P1"/><score-part id="P2"/></part-list>
      <part id="P1"><measure number="1"><attributes><divisions>4</divisions></attributes>${sound(70)}<note><rest/><duration>16</duration></note></measure></part>
      <part id="P2"><measure number="1">${ATTR}${sound(90)}${q('D')}${q('E')}</measure></part></score-partwise>`;
    const root = xmlToNode(text);
    const kept = keepOnlyPart(root, 'P2');
    expect(kept.ok && tempoMap(xmlToNode(serializeXml(kept.value)))).toEqual(tempoMap(root, 'P2'));
    expect(tempoMap(root, 'P2')).toEqual({ ok: true, value: [{ beat: 0, bpm: 70 }] });
  });

  it('keepOnlyPart: a missing part or a non-score root is import.badFile', () => {
    const missing = keepOnlyPart(two(), 'P9');
    expect(!missing.ok && missing.error.code).toBe('import.badFile');
    const timewise = keepOnlyPart(xmlToNode('<score-timewise/>'), 'P1');
    expect(!timewise.ok && timewise.error.code).toBe('import.badFile');
  });
});
