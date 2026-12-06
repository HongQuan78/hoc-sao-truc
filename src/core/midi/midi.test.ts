import { describe, expect, it } from 'vitest';
import { xmlToNode } from '../../test-fixtures/musicxml/golden';
import { parseScore } from '../musicxml';
import {
  fifthsOfTonic,
  guessKeyFifths,
  isOffGrid,
  meloCandidates,
  melodyLine,
  midiDefaults,
  monophonic,
  offGridRatio,
  preferredCandidate,
  quantise,
  STEPS_PER_QUARTER,
  toMusicXml,
  type Grid,
  type MidiNote,
  type MidiSong,
  type MidiTrack,
} from './index';

const PPQ = 480;

/** [midi, startQuarter, lengthQuarter] → ticks. */
const notes = (...rows: [number, number, number][]): MidiNote[] =>
  rows.map(([midi, s, l]) => ({ midi, ticks: Math.round(s * PPQ), durationTicks: Math.round(l * PPQ) }));

const track = (index: number, n: MidiNote[], extra: Partial<MidiTrack> = {}): MidiTrack => ({
  index,
  name: `T${index}`,
  instrument: 'flute',
  channel: 0,
  percussion: false,
  notes: n,
  ...extra,
});

const song = (tracks: MidiTrack[], extra: Partial<MidiSong> = {}): MidiSong => ({
  name: '',
  ppq: PPQ,
  tracks,
  tempoBpm: null,
  timeSignature: null,
  keyFifths: null,
  ...extra,
});

/** Converts a song's track through MusicXML and parses it back like an imported file. */
function roundTrip(s: MidiSong, trackIndex: number, grid: Grid, keyFifths = 0, time = { beats: 4, beatType: 4 }) {
  const line = melodyLine(s, trackIndex, grid);
  const xml = toMusicXml({
    notes: line.notes,
    stepsPerQuarter: STEPS_PER_QUARTER[grid],
    keyFifths,
    time,
    tempoBpm: midiDefaults(s, trackIndex).tempoBpm,
    title: 'Round trip',
  });
  const parsed = parseScore(xmlToNode(xml), 'x.mid');
  if (!parsed.ok) throw new Error(parsed.error.code);
  return { xml, ...parsed.value };
}

const SCALE = notes([74, 0, 1], [76, 1, 1], [78, 2, 1], [79, 3, 1], [81, 4, 2], [83, 6, 1], [86, 7, 1]);

describe('core/midi track pick (CAP-4)', () => {
  it('single on-grid track: one candidate, nothing moved, key/time/tempo from the meta-events', () => {
    const s = song([track(0, SCALE)], { tempoBpm: 96, timeSignature: { beats: 3, beatType: 4 }, keyFifths: 2 });
    expect(meloCandidates(s)).toHaveLength(1);
    const line = melodyLine(s, 0, 'eighth');
    expect(line.stats).toEqual({ moved: 0, offGridRatio: 0, noteCount: 7 });
    expect(line.offGrid).toBe(false);
    expect(midiDefaults(s, 0)).toEqual({
      keyFifths: 2,
      keyFromFile: true,
      time: { beats: 3, beatType: 4 },
      timeFromFile: true,
      tempoBpm: 96,
    });
  });

  it('multi-track: drums (channel 10) and empty tracks hidden; the highest average pitch is preselected', () => {
    const s = song([
      track(0, []),
      track(1, notes([50, 0, 2], [45, 2, 2]), { name: 'Bass' }),
      track(2, SCALE, { name: 'Sáo' }),
      track(3, notes([36, 0, 1], [38, 1, 1]), { name: 'Kit', channel: 9 }),
      track(4, notes([80, 0, 1]), { name: 'Perc', percussion: true }),
    ]);
    const c = meloCandidates(s);
    expect(c.map((x) => x.name)).toEqual(['Bass', 'Sáo']);
    expect(c[1]).toMatchObject({ trackIndex: 2, noteCount: 7, lowestMidi: 74, highestMidi: 86 });
    expect(preferredCandidate(c)?.trackIndex).toBe(2);
  });

  it('no melody: only drums or zero notes gives no candidates', () => {
    expect(meloCandidates(song([track(0, notes([36, 0, 1]), { channel: 9 }), track(1, [])]))).toEqual([]);
    expect(preferredCandidate([])).toBeNull();
  });
});

describe('core/midi monophonic reduction', () => {
  it('chords keep the top note; a note still sounding is cut at the next onset', () => {
    const line = monophonic([
      { midi: 72, start: 0, duration: 4 },
      { midi: 76, start: 0, duration: 4 },
      { midi: 79, start: 0, duration: 2 },
      { midi: 81, start: 2, duration: 2 },
      { midi: 74, start: 3, duration: 1 },
    ]);
    expect(line).toEqual([
      { midi: 79, start: 0, duration: 2 },
      { midi: 81, start: 2, duration: 1 },
      { midi: 74, start: 3, duration: 1 },
    ]);
  });

  it('chord notes a few ticks apart snap together and still keep only the top note', () => {
    const s = song([track(0, [
      { midi: 72, ticks: 3, durationTicks: 470 },
      { midi: 79, ticks: 0, durationTicks: 480 },
      { midi: 76, ticks: 5, durationTicks: 475 },
    ])]);
    const line = melodyLine(s, 0, 'eighth');
    expect(line.notes).toEqual([{ midi: 79, start: 0, duration: 2 }]);
    // The dropped chord tones moved; the kept note did not, so "moved" never exceeds the line.
    expect(line.stats).toMatchObject({ moved: 0, noteCount: 1 });
  });
});

describe('core/midi quantise and off-grid', () => {
  it('snaps to the chosen grid, at least one step long, and counts moved notes', () => {
    const q = quantise([{ midi: 74, ticks: 250, durationTicks: 30 }, { midi: 76, ticks: 480, durationTicks: 480 }], PPQ, 'eighth');
    expect(q.notes).toEqual([
      { midi: 74, start: 1, duration: 1 },
      { midi: 76, start: 2, duration: 2 },
    ]);
    expect(q.moved).toBe(1);
  });

  it('triplets sit on the triplet grid; exactly ⅓ step off a straight grid is not off-grid', () => {
    const triplets = notes([74, 0, 1 / 3], [76, 1 / 3, 1 / 3], [78, 2 / 3, 1 / 3], [79, 1, 1]);
    expect(offGridRatio(triplets, PPQ, 'eighthTriplet')).toBe(0);
    expect(offGridRatio(triplets, PPQ, 'eighth')).toBe(0);
    expect(isOffGrid(triplets, PPQ, 'eighthTriplet')).toBe(false);
    // On the sixteenth grid the triplet onsets sit at 4/3 and 8/3 steps: exactly ⅓ off.
    expect(isOffGrid(triplets, PPQ, 'sixteenth')).toBe(false);
  });

  it('live-played timing (>25% onsets off by > ⅓ step) is flagged; on-grid notes are not', () => {
    // Offsets of ~0.2 quarter are > ⅓ of an eighth step (0.167 quarter) off the beat.
    const jitter = [0.2, -0.22, 0.21, 0, -0.2, 0, 0.23, -0.21];
    const live: MidiNote[] = jitter.map((j, i) => ({ midi: 74 + i, ticks: Math.round((i + 1 + j) * PPQ), durationTicks: 400 }));
    expect(offGridRatio(live, PPQ, 'eighth')).toBe(0.75);
    expect(isOffGrid(live, PPQ, 'eighth')).toBe(true);
    expect(isOffGrid(SCALE, PPQ, 'eighth')).toBe(false);
    const line = melodyLine(song([track(0, live)]), 0, 'eighth');
    expect(line.offGrid).toBe(true);
    expect(line.notes.length).toBeGreaterThan(0);
  });
});

describe('core/midi key and time guess', () => {
  it('no meta-events: key guessed from the pitch-class profile, 4/4, default tempo', () => {
    const gMajor = notes([67, 0, 2], [69, 2, 1], [71, 3, 1], [72, 4, 1], [74, 5, 2], [76, 7, 1], [78, 8, 1], [79, 9, 2], [74, 11, 1]);
    expect(midiDefaults(song([track(0, gMajor)]), 0)).toEqual({
      keyFifths: 1,
      keyFromFile: false,
      time: { beats: 4, beatType: 4 },
      timeFromFile: false,
      tempoBpm: 100,
    });
    const fMajor = [65, 67, 69, 70, 72, 74, 76, 77, 72, 65].map((midi) => ({ midi, duration: 1 }));
    expect(guessKeyFifths(fMajor)).toBe(-1);
    expect(guessKeyFifths([])).toBe(0);
  });

  it('tonics map to the spelling with fewer accidentals', () => {
    expect(fifthsOfTonic(0)).toBe(0);
    expect(fifthsOfTonic(1)).toBe(-5); // D♭ rather than C♯
    expect(fifthsOfTonic(6)).toBe(6); // F♯ on the G♭ tie
    expect(fifthsOfTonic(10)).toBe(-2);
  });
});

describe('core/midi → MusicXML round trip (AD-5)', () => {
  it('parseScore reads back the quantised pitches and beats, with key, time and tempo', () => {
    const s = song([track(0, SCALE)], { tempoBpm: 84 });
    const { meta, notes: parsed, xml } = roundTrip(s, 0, 'eighth', 2, { beats: 3, beatType: 4 });
    expect(parsed.map((n) => n.midi)).toEqual([74, 76, 78, 79, 81, 83, 86]);
    expect(parsed.map((n) => n.startBeat)).toEqual([0, 1, 2, 3, 4, 6, 7]);
    expect(parsed.map((n) => n.durationBeat)).toEqual([1, 1, 1, 1, 2, 1, 1]);
    expect(parsed.map((n) => n.measureIndex)).toEqual([0, 0, 0, 1, 1, 2, 2]);
    expect(meta).toMatchObject({ keyFifths: 2, timeSignature: { beats: 3, beatType: 4 }, tempoBpm: 84, title: 'Round trip' });
    expect(xml).toContain('<fifths>2</fifths>');
    expect(xml).toContain('<time><beats>3</beats><beat-type>4</beat-type></time>');
  });

  it('a note across the barline is tied and reads back as one note; a leading rest is kept', () => {
    const s = song([track(0, notes([74, 1, 1], [76, 2, 4], [78, 6, 2]))]);
    const { notes: parsed, xml } = roundTrip(s, 0, 'eighth');
    expect(parsed.map((n) => [n.midi, n.startBeat, n.durationBeat])).toEqual([
      [74, 1, 1],
      [76, 2, 4],
      [78, 6, 2],
    ]);
    expect(xml).toContain('<tie type="start"/>');
    expect(xml).toContain('<rest/>');
  });

  it('triplet and sixteenth grids keep their timing', () => {
    const tri = song([track(0, notes([74, 0, 1 / 3], [76, 1 / 3, 1 / 3], [78, 2 / 3, 1 / 3], [79, 1, 3]))]);
    const t = roundTrip(tri, 0, 'eighthTriplet');
    expect(t.notes.map((n) => n.startBeat)).toEqual([0, 0.333333, 0.666667, 1]);
    expect(t.xml).toContain('<time-modification>');
    const six = song([track(0, notes([74, 0, 0.25], [76, 0.25, 0.75], [78, 1, 3]))]);
    const x = roundTrip(six, 0, 'sixteenth');
    expect(x.notes.map((n) => [n.startBeat, n.durationBeat])).toEqual([
      [0, 0.25],
      [0.25, 0.75],
      [1, 3],
    ]);
  });

  it('chords in the track come out as one voice with the top notes', () => {
    const s = song([track(0, notes([72, 0, 2], [79, 0, 1], [76, 0, 2], [81, 1, 1]))]);
    const { notes: parsed } = roundTrip(s, 0, 'eighth');
    expect(parsed.map((n) => [n.midi, n.startBeat, n.durationBeat])).toEqual([
      [79, 0, 1],
      [81, 1, 1],
    ]);
  });

  it('C major uses the mixed spelling C♯, E♭, F♯, A♭, B♭', () => {
    const xml = toMusicXml({
      notes: [61, 63, 66, 68, 70].map((midi, i) => ({ midi, start: i * 2, duration: 2 })),
      stepsPerQuarter: 2,
      keyFifths: 0,
      time: { beats: 4, beatType: 4 },
      tempoBpm: 100,
      title: 'x',
    });
    const spelled = [...xml.matchAll(/<step>([A-G])<\/step>(?:<alter>(-?1)<\/alter>)?/g)].map((m) => m[1] + (m[2] ?? ''));
    expect(spelled).toEqual(['C1', 'E-1', 'F1', 'A-1', 'B-1']);
  });

  it('flat keys spell with flats and the title is escaped', () => {
    const xml = toMusicXml({
      notes: [{ midi: 70, start: 0, duration: 2 }],
      stepsPerQuarter: 2,
      keyFifths: -2,
      time: { beats: 4, beatType: 4 },
      tempoBpm: 100,
      title: 'A & B <1>',
    });
    expect(xml).toContain('<step>B</step><alter>-1</alter><octave>4</octave>');
    expect(xml).toContain('<work-title>A &amp; B &lt;1&gt;</work-title>');
  });
});

/** Converts [midi, startQuarter, lengthQuarter] rows straight to MusicXML on a grid of `steps` per quarter. */
function engraveXml(time: { beats: number; beatType: number }, steps: number, rows: [number, number, number][]): string {
  return toMusicXml({
    notes: rows.map(([midi, s, l]) => ({ midi, start: Math.round(s * steps), duration: Math.round(l * steps) })),
    stepsPerQuarter: steps,
    keyFifths: 0,
    time,
    tempoBpm: 100,
    title: 'x',
  });
}

/**
 * Each written note as a token: `R` for a rest, the type, `.` per dot, `3` for
 * a triplet, `~` when tied onward, `[`/`]` for a tuplet start/stop; bars split by `|`.
 */
function engraving(xml: string): string {
  return [...xml.matchAll(/<measure[^>]*>(.*?)<\/measure>/g)]
    .map(([, bar]) =>
      [...bar.matchAll(/<note>(.*?)<\/note>/g)]
        .map(([, n]) => {
          if (n.includes('<rest measure="yes"/>')) return 'R-bar';
          const type = /<type>([^<]+)<\/type>/.exec(n)?.[1] ?? '?';
          return (
            (n.includes('<rest/>') ? 'R' : '') +
            type +
            '.'.repeat((n.match(/<dot\/>/g) ?? []).length) +
            (n.includes('<time-modification>') ? '3' : '') +
            (n.includes('<tie type="start"/>') ? '~' : '') +
            (n.includes('<tuplet type="start" bracket="yes"/>') ? '[' : '') +
            (n.includes('<tuplet type="stop"/>') ? ']' : '')
          );
        })
        .join(' '),
    )
    .join(' | ');
}

type Written = { rest: boolean; start: number; length: number; dots: number; tied: boolean; tuplet: string };

/** Every written note/rest with its bar-relative start and length in quarters. */
function written(xml: string): Written[][] {
  const divisions = Number(/<divisions>(\d+)<\/divisions>/.exec(xml)![1]);
  return [...xml.matchAll(/<measure[^>]*>(.*?)<\/measure>/g)].map(([, bar]) => {
    let at = 0;
    return [...bar.matchAll(/<note>(.*?)<\/note>/g)].map(([, n]) => {
      const length = Number(/<duration>(\d+)<\/duration>/.exec(n)![1]) / divisions;
      const w = {
        rest: n.includes('<rest'),
        start: at,
        length,
        dots: (n.match(/<dot\/>/g) ?? []).length,
        tied: n.includes('<tie type="start"/>'),
        tuplet: (n.includes('<tuplet type="start"') ? '[' : '') + (n.includes('<tuplet type="stop"') ? ']' : ''),
      };
      at += length;
      return w;
    });
  });
}

const FOUR = { beats: 4, beatType: 4 };
const THREE = { beats: 3, beatType: 4 };
const SIX_EIGHT = { beats: 6, beatType: 8 };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;
const onGrid = (x: number, unit: number) => near(x / unit, Math.round(x / unit));

describe('core/midi engraving keeps the beat visible (story 23)', () => {
  it('4/4 off-beat: the note across beat 2 is eighth ~ eighth', () => {
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 0.5], [76, 0.5, 1], [78, 1.5, 0.5]]))).toBe(
      'eighth eighth~ eighth eighth Rhalf',
    );
  });

  it('4/4 on-beat dotted quarters on beats 1 and 3; from beat 2 it would hide the middle', () => {
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 1.5]]))).toBe('quarter. Reighth Rhalf');
    expect(engraving(engraveXml(FOUR, 2, [[74, 2, 1.5]]))).toBe('Rhalf quarter. Reighth');
    expect(engraving(engraveXml(FOUR, 2, [[74, 1, 1.5]]))).toBe('Rquarter quarter~ eighth Reighth Rquarter');
  });

  it('4/4 middle of the bar: half from beat 2, quarter ~ half to the end, dotted half from beat 1', () => {
    expect(engraving(engraveXml(FOUR, 2, [[74, 1, 2]]))).toBe('Rquarter half Rquarter');
    expect(engraving(engraveXml(FOUR, 2, [[74, 1, 3]]))).toBe('Rquarter quarter~ half');
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 3]]))).toBe('half. Rquarter');
  });

  it('3/4 and 2/4 take a dotted quarter from any beat', () => {
    expect(engraving(engraveXml(THREE, 2, [[74, 1, 1.5]]))).toBe('Rquarter quarter. Reighth');
    expect(engraving(engraveXml({ beats: 2, beatType: 4 }, 2, [[74, 0, 1.5]]))).toBe('quarter. Reighth');
  });

  it('6/8 ties at the dotted-quarter beat; a whole bar is a dotted half', () => {
    expect(engraving(engraveXml(SIX_EIGHT, 2, [[74, 0.5, 1.5]]))).toBe('Reighth quarter~ eighth Rquarter');
    expect(engraving(engraveXml(SIX_EIGHT, 2, [[74, 0, 3]]))).toBe('half.');
  });

  it('9/8 and 12/8 write whole beats as dotted values', () => {
    expect(engraving(engraveXml({ beats: 9, beatType: 8 }, 2, [[74, 0, 4.5]]))).toBe('half.~ quarter.');
    expect(engraving(engraveXml({ beats: 12, beatType: 8 }, 2, [[74, 0, 6]]))).toBe('half.~ half.');
  });

  it('simple-meter rests are never dotted and always show the middle of a 4/4 bar', () => {
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 0.5], [76, 2, 2]]))).toBe('eighth Reighth Rquarter half');
    expect(engraving(engraveXml(FOUR, 2, [[74, 3, 1]]))).toBe('Rhalf Rquarter quarter');
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 1], [76, 3, 1]]))).toBe('quarter Rquarter Rquarter quarter');
    expect(engraving(engraveXml(FOUR, 2, [[74, 0, 2]]))).toBe('half Rhalf');
    expect(engraving(engraveXml(THREE, 2, [[74, 0, 1]]))).toBe('quarter Rquarter Rquarter');
    const xml = engraveXml(FOUR, 2, [[74, 4, 4]]);
    expect(engraving(xml)).toBe('R-bar | whole');
    expect(xml).toContain('<rest measure="yes"/>');
  });

  it('compound-meter rests take whole dotted beats', () => {
    expect(engraving(engraveXml({ beats: 12, beatType: 8 }, 2, [[74, 3, 3]]))).toBe('Rhalf. half.');
  });

  it('triplets inside a beat get a bracket: three eighth-triplets, and quarter-triplet + eighth-triplet', () => {
    const three = engraveXml(FOUR, 3, [[74, 0, 1 / 3], [76, 1 / 3, 1 / 3], [78, 2 / 3, 1 / 3], [79, 1, 3]]);
    expect(engraving(three)).toBe('eighth3[ eighth3 eighth3] quarter~ half');
    expect(three).toContain('<notations><tuplet type="start" bracket="yes"/></notations>');
    expect(three).toContain('<notations><tuplet type="stop"/></notations>');
    const mixed = engraveXml(FOUR, 3, [[74, 0, 2 / 3], [76, 2 / 3, 1 / 3], [78, 1, 3]]);
    expect(engraving(mixed)).toBe('quarter3[ eighth3] quarter~ half');
  });

  it('a group cut short closes on its last triplet piece, or on one piece alone', () => {
    // 3/8, six steps a quarter: an eighth-triplet + sixteenth-triplet rest is half a quarter.
    expect(engraving(engraveXml({ beats: 3, beatType: 8 }, 6, [[74, 0, 1], [76, 1, 1 / 3]]))).toBe(
      'quarter eighth3[ R16th3]',
    );
    expect(engraving(engraveXml({ beats: 3, beatType: 8 }, 6, [[74, 0, 1 / 3], [76, 0.5, 1]]))).toBe(
      'eighth3[ R16th3] quarter',
    );
    expect(engraving(engraveXml(FOUR, 6, [[74, 0, 1 / 6], [76, 1 / 6, 5 / 6], [78, 1, 3]]))).toBe(
      '16th3[ 16th3~ quarter3] quarter~ half',
    );
    // Twelve steps a quarter: a lone sixteenth-triplet before a plain sixteenth, a lone triplet rest at the beat.
    expect(engraving(engraveXml(FOUR, 12, [[74, 0, 1 / 6], [76, 1 / 6, 1 / 4]]))).toBe(
      '16th3[] 16th R32nd3[] Reighth Rquarter Rhalf',
    );
  });

  it('4/4 quarter-triplets from beat 1 or 3 stay one bracket with no ties; from beat 2 they split at the beat', () => {
    const q3 = (s: number): [number, number, number][] => [
      [74, s, 2 / 3],
      [76, s + 2 / 3, 2 / 3],
      [78, s + 4 / 3, 2 / 3],
    ];
    const one = engraveXml(FOUR, 3, [...q3(0), [79, 2, 2]]);
    expect(engraving(one)).toBe('quarter3[ quarter3 quarter3] half');
    expect(engraving(engraveXml(FOUR, 3, [[79, 0, 2], ...q3(2)]))).toBe('half quarter3[ quarter3 quarter3]');
    const off = engraveXml(FOUR, 3, [[79, 0, 1], ...q3(1), [81, 3, 1]]);
    expect(engraving(off)).toBe('quarter quarter3[ eighth3~] eighth3[ quarter3] quarter');
    expect(off).toContain('<notations><tied type="start"/><tuplet type="stop"/></notations>');
    expect(off).toContain('<notations><tied type="stop"/><tuplet type="start" bracket="yes"/></notations>');
    // A half-triplet + quarter-triplet over beats 1–2.
    expect(engraving(engraveXml(FOUR, 3, [[74, 0, 4 / 3], [76, 4 / 3, 2 / 3], [78, 2, 2]]))).toBe(
      'half3[ quarter3] half',
    );
    // A rest inside the span is a triplet rest in the same bracket.
    expect(engraving(engraveXml(FOUR, 3, [[74, 0, 2 / 3], [78, 4 / 3, 2 / 3], [79, 2, 2]]))).toBe(
      'quarter3[ Rquarter3 quarter3] half',
    );
  });

  it('three quarter-triplets in 2/2 close as one group at the half-note beat', () => {
    const xml = engraveXml({ beats: 2, beatType: 2 }, 3, [[74, 0, 2 / 3], [76, 2 / 3, 2 / 3], [78, 4 / 3, 2 / 3], [79, 2, 2]]);
    expect(engraving(xml)).toBe('quarter3[ quarter3 quarter3] half');
  });

  it('6/8 on the triplet grid: six divisions a quarter, no bracket crosses the dotted-quarter beat', () => {
    const xml = engraveXml(SIX_EIGHT, 3, [
      [74, 0, 1 / 3],
      [76, 1 / 3, 1 / 3],
      [78, 2 / 3, 1 / 3],
      [79, 1, 2 / 3],
      [81, 5 / 3, 1 / 3],
      [83, 2, 1],
    ]);
    expect(xml).toContain('<divisions>6</divisions>');
    expect(engraving(xml)).toBe('eighth3[ eighth3 eighth3] eighth~ 16th3[ eighth3] quarter');
    for (const bar of written(xml)) {
      let open: number | null = null;
      for (const w of bar) {
        if (w.tuplet.includes('[')) open = w.start;
        if (w.tuplet.includes(']')) {
          const end = w.start + w.length;
          expect(Math.floor(open! / 1.5 + 1e-9)).toBe(Math.ceil(end / 1.5 - 1e-9) - 1);
          open = null;
        }
      }
    }
  });

  it('12/8 keeps the middle of the bar visible for notes and rests from beat 2', () => {
    const TWELVE = { beats: 12, beatType: 8 };
    expect(engraving(engraveXml(TWELVE, 2, [[74, 1.5, 4.5]]))).toBe('Rquarter. quarter.~ half.');
    expect(engraving(engraveXml(TWELVE, 2, [[74, 1.5, 3]]))).toBe('Rquarter. half. Rquarter.');
    expect(engraving(engraveXml(TWELVE, 2, [[74, 0, 1.5], [76, 4.5, 1.5]]))).toBe('quarter. Rquarter. Rquarter. quarter.');
  });

  it('compound rests are dotted only for whole beats; off-beat leftovers are written shortest first', () => {
    expect(engraving(engraveXml(SIX_EIGHT, 4, [[74, 0, 0.75], [76, 1.5, 1.5]]))).toBe('eighth. R16th Reighth quarter.');
    expect(engraving(engraveXml(FOUR, 4, [[74, 0, 0.25], [76, 1, 3]]))).toBe('16th R16th Reighth quarter~ half');
  });

  it('the half-triplet appears only inside a 4/4 quarter-triplet span', () => {
    const six = engraveXml(SIX_EIGHT, 3, [[74, 0, 4 / 3]]);
    expect(engraving(six)).toBe('quarter~ eighth3[ R16th3] Rquarter.');
    const cut = engraveXml({ beats: 2, beatType: 2 }, 3, [[74, 0, 4 / 3]]);
    expect(engraving(cut)).toBe('quarter~ eighth3[ Rquarter3] Rhalf');
    // 4/2 beats in halves: no quarter-triplet span, so no half-triplet.
    const fourTwo = engraveXml({ beats: 4, beatType: 2 }, 3, [[74, 0, 8 / 3], [76, 8 / 3, 4 / 3]]);
    expect(engraving(fourTwo)).toBe('half~ quarter3[ eighth3~] quarter Rwhole');
    for (const xml of [six, cut, fourTwo]) expect(engraving(xml)).not.toContain('half3');
  });

  it('over many lines and meters, every written piece follows the rules and the line reads back unchanged', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    // [time, beat in quarters, compound, middle of the bar in quarters (four-beat meters)]
    const meters: [{ beats: number; beatType: number }, number, boolean, number | null][] = [
      [FOUR, 1, false, 2],
      [THREE, 1, false, null],
      [SIX_EIGHT, 1.5, true, null],
      [{ beats: 12, beatType: 8 }, 1.5, true, 3],
    ];
    for (const [time, beat, compound, mid] of meters) {
      for (let run = 0; run < 20; run++) {
        const rows: [number, number, number][] = [];
        let at = 0;
        while (at < 24) {
          const gap = rand() < 0.25 ? Math.ceil(rand() * 6) / 4 : 0;
          const len = Math.ceil(rand() * 12) / 4;
          rows.push([72 + Math.floor(rand() * 12), at + gap, len]);
          at += gap + len;
        }
        const xml = engraveXml(time, 4, rows);
        const parsed = parseScore(xmlToNode(xml), 'x.mid');
        if (!parsed.ok) throw new Error(parsed.error.code);
        expect(parsed.value.notes.map((n) => [n.midi, n.startBeat, n.durationBeat])).toEqual(rows);
        for (const bar of written(xml)) {
          for (const w of bar) {
            const end = w.start + w.length;
            const crossesMid = mid !== null && w.start < mid - 1e-6 && end > mid + 1e-6;
            if (w.rest && (!compound || w.dots > 0)) {
              // Simple-meter rests are never dotted; compound rests only as whole dotted beats.
              expect(compound && onGrid(w.length, beat)).toBe(w.dots > 0);
            }
            if (!onGrid(w.start, beat)) {
              expect(end).toBeLessThanOrEqual((Math.floor(w.start / beat) + 1) * beat + 1e-6);
              continue;
            }
            if (w.length < beat - 1e-6) continue;
            if (w.rest) {
              expect(crossesMid).toBe(false);
              if (!compound && w.length > beat + 1e-6) expect(near(w.start, 0) || (mid !== null && near(w.start, mid))).toBe(true);
              continue;
            }
            const dottedBeat = !compound && near(w.length, 1.5 * beat);
            expect(onGrid(w.length, beat) || dottedBeat).toBe(true);
            if (crossesMid) {
              // From the bar start, or a two-beat value from beat 2 that ends the note.
              const fromTwo = near(w.start, beat) && near(w.length, 2 * beat) && !w.tied;
              expect(near(w.start, 0) || fromTwo).toBe(true);
            }
          }
        }
      }
    }
  });
});

describe('core/midi engraving round trip (story 23)', () => {
  it('a syncopated 4/4 line with dotted quarters reads back with the same pitches, starts and lengths', () => {
    const rows: [number, number, number][] = [
      [74, 0, 1.5],
      [76, 1.5, 0.5],
      [78, 2, 0.5],
      [79, 2.5, 1],
      [81, 3.5, 2],
      [83, 5.5, 2.5],
    ];
    const { notes: parsed, xml } = roundTrip(song([track(0, notes(...rows))]), 0, 'eighth');
    expect(parsed.map((n) => [n.midi, n.startBeat, n.durationBeat])).toEqual(rows);
    expect(engraving(xml)).toBe('quarter. eighth eighth eighth~ eighth eighth~ | quarter. eighth~ half');
  });

  it('a 6/8 line reads back with the same timing', () => {
    const rows: [number, number, number][] = [
      [74, 0, 1],
      [76, 1, 1],
      [78, 2, 1],
      [79, 3, 1.5],
      [81, 4.5, 3],
      [83, 7.5, 1.5],
    ];
    const { notes: parsed, xml } = roundTrip(song([track(0, notes(...rows))]), 0, 'eighth', 0, SIX_EIGHT);
    expect(parsed.map((n) => [n.midi, n.startBeat, n.durationBeat])).toEqual(rows);
    expect(engraving(xml)).toBe('quarter eighth~ eighth quarter | quarter. quarter.~ | quarter. quarter.');
  });

  it('a triplet line reads back with the same timing and bracketed groups', () => {
    const s = song([
      track(
        0,
        notes([74, 0, 1 / 3], [76, 1 / 3, 1 / 3], [78, 2 / 3, 1 / 3], [79, 1, 2 / 3], [81, 5 / 3, 4 / 3], [83, 3, 1], [74, 4, 2 / 3], [76, 14 / 3, 2 / 3], [78, 16 / 3, 2 / 3], [79, 6, 2]),
      ),
    ]);
    const { notes: parsed, xml } = roundTrip(s, 0, 'eighthTriplet');
    expect(parsed.map((n) => n.midi)).toEqual([74, 76, 78, 79, 81, 83, 74, 76, 78, 79]);
    expect(parsed.map((n) => n.startBeat)).toEqual([0, 0.333333, 0.666667, 1, 1.666667, 3, 4, 4.666667, 5.333333, 6]);
    expect(parsed.map((n) => n.durationBeat)).toEqual([
      0.333333, 0.333333, 0.333333, 0.666667, 1.333333, 1, 0.666667, 0.666667, 0.666667, 2,
    ]);
    expect(engraving(xml)).toBe(
      'eighth3[ eighth3 eighth3] quarter3[ eighth3~] quarter quarter | quarter3[ quarter3 quarter3] half',
    );
  });
});
