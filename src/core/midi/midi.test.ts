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
