/**
 * MusicXML → ExpectedNote derivation (AD-5, AD-13). Pure: it reads an
 * `XmlNode` tree and never touches the DOM.
 *
 * Rules: part 1, voice 1, top note of a chord; ties merged into the first
 * note; grace notes, cue notes and rests skipped; `<backup>` / `<forward>`
 * move the time cursor; `<divisions>` changes are honoured; sounding midi =
 * written + `<transpose>` chromatic + 12·octave-change; repeats and voltas are
 * unrolled (D.C. / D.S. / coda are not). Beats are quarter notes.
 */
import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';
import type { ExpectedNote, NoteKey, TimeSignature } from '../schemas';
import { at, child, childrenNamed, descendants, textAt, type XmlNode } from './xml-node';

/** Bump whenever the derivation changes: cached ExpectedNote rows are keyed by it (AD-5). */
export const PARSER_VERSION = 1;

export const DEFAULT_TEMPO_BPM = 100;
export const DEFAULT_TIME_SIGNATURE: TimeSignature = { beats: 4, beatType: 4 };

/** An ExpectedNote before it is bound to a stored score. */
export type ParsedNote = Omit<ExpectedNote, 'scoreId' | 'transpose' | 'parserVersion'>;

export type ScoreMeta = {
  title: string;
  /** Circle-of-fifths position from the first `<attributes>`, clamped to −7..7. */
  keyFifths: number;
  timeSignature: TimeSignature;
  /** Quarter-note BPM from the first `<sound tempo>`. */
  tempoBpm: number;
  noteCount: number;
  /** Sounding midi of the lowest / highest expected note. */
  lowestMidi: number;
  highestMidi: number;
};

export type ParsedScore = { meta: ScoreMeta; notes: ParsedNote[] };

/** Beats are rounded so keys stay stable across float noise (e.g. triplets). */
const roundBeat = (x: number): number => Math.round(x * 1e6) / 1e6;

/** `measureIndex:beatInMeasure:passIndex` — the only join key (AD-13). */
export const noteKeyOf = (measureIndex: number, beatInMeasure: number, passIndex: number): NoteKey =>
  `${measureIndex}:${roundBeat(beatInMeasure)}:${passIndex}`;

/** A <duration> in divisions; missing or negative counts as 0. */
const durationOf = (node: XmlNode): number => Math.max(0, num(textAt(node, 'duration'), 0));

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Upper bound on played measures (repeats unrolled); also caps MIDI conversion size. */
export const MAX_UNROLLED_MEASURES = 10_000;

type RawEvent = {
  onset: number;
  duration: number;
  midi: number;
  tieStart: boolean;
  tieStop: boolean;
  /** The <note> element this event came from (the kept top note of a chord). */
  node: XmlNode;
};

type RawMeasure = {
  label: string;
  /** Actual length in quarter beats (a pickup is shorter than the time signature). */
  length: number;
  /** The time signature in force in this measure. */
  time: TimeSignature;
  events: RawEvent[];
  forwardRepeat: boolean;
  /** `times` of a backward repeat on this measure, or null. */
  backwardTimes: number | null;
  /** The volta numbers this measure belongs to, or null outside an ending. */
  ending: number[] | null;
  /** This measure closes its volta (ending stop / discontinue). */
  endingStops: boolean;
};

const num = (s: string | undefined, fallback: number): number => {
  const n = s === undefined || s.trim() === '' ? NaN : Number(s);
  return Number.isFinite(n) ? n : fallback;
};

function stripExtension(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? fileName;
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function titleOf(root: XmlNode, fileName: string): string {
  return textAt(root, 'work', 'work-title') || textAt(root, 'movement-title') || stripExtension(fileName);
}

function parseTime(time: XmlNode | undefined): TimeSignature | null {
  if (!time) return null;
  const beats = textAt(time, 'beats')
    .split('+')
    .reduce((sum, part) => sum + num(part, NaN), 0);
  const beatType = num(textAt(time, 'beat-type'), NaN);
  return beats > 0 && beatType > 0 ? { beats, beatType } : null;
}

const parseEndingNumbers = (s: string | undefined): number[] =>
  (s ?? '')
    .split(/[\s,]+/)
    .map((x) => Number.parseInt(x, 10))
    .filter((n) => Number.isInteger(n) && n > 0);

function pitchOf(note: XmlNode): number | null {
  const pitch = child(note, 'pitch');
  if (!pitch) return null;
  const pc = STEP_PC[textAt(pitch, 'step').toUpperCase()];
  const octave = num(textAt(pitch, 'octave'), NaN);
  if (pc === undefined || !Number.isInteger(octave)) return null;
  const alter = Math.round(num(textAt(pitch, 'alter'), 0));
  return (octave + 1) * 12 + pc + alter;
}

function tieFlags(note: XmlNode): { tieStart: boolean; tieStop: boolean } {
  const types = [
    ...childrenNamed(note, 'tie').map((t) => t.attrs.type),
    ...childrenNamed(child(note, 'notations'), 'tied').map((t) => t.attrs.type),
  ];
  return {
    tieStart: types.includes('start') || types.includes('continue'),
    tieStop: types.includes('stop') || types.includes('continue'),
  };
}

/** Pass 1: one RawMeasure per `<measure>`, in document order. */
function readMeasures(part: XmlNode): RawMeasure[] {
  const measures: RawMeasure[] = [];
  let divisions = 1;
  let chromatic = 0;
  let time: TimeSignature = DEFAULT_TIME_SIGNATURE;
  let openEnding: number[] | null = null;

  childrenNamed(part, 'measure').forEach((m, i) => {
    const events: RawEvent[] = [];
    let cursor = 0;
    let maxCursor = 0;
    let prevOnset = 0;
    /** Index in `events` of the voice-1 note a following `<chord/>` belongs to, or -1. */
    let chordBase = -1;
    let forwardRepeat = false;
    let backwardTimes: number | null = null;
    let endingStops = false;

    for (const c of m.children) {
      switch (c.name) {
        case 'attributes': {
          const d = num(textAt(c, 'divisions'), NaN);
          if (d > 0) divisions = d;
          const tr = child(c, 'transpose');
          if (tr) chromatic = Math.round(num(textAt(tr, 'chromatic'), 0)) + 12 * Math.round(num(textAt(tr, 'octave-change'), 0));
          time = parseTime(child(c, 'time')) ?? time;
          break;
        }
        case 'backup':
          cursor = Math.max(0, cursor - durationOf(c) / divisions);
          break;
        case 'forward':
          cursor += durationOf(c) / divisions;
          maxCursor = Math.max(maxCursor, cursor);
          break;
        case 'barline': {
          const repeat = child(c, 'repeat');
          if (repeat?.attrs.direction === 'forward') forwardRepeat = true;
          if (repeat?.attrs.direction === 'backward') backwardTimes = Math.max(1, Math.round(num(repeat.attrs.times, 2)));
          const ending = child(c, 'ending');
          if (ending?.attrs.type === 'start') openEnding = parseEndingNumbers(ending.attrs.number);
          if (ending && (ending.attrs.type === 'stop' || ending.attrs.type === 'discontinue')) endingStops = true;
          break;
        }
        case 'note': {
          if (child(c, 'grace')) {
            chordBase = -1;
            break;
          }
          const isChord = Boolean(child(c, 'chord'));
          const duration = durationOf(c) / divisions;
          const onset = isChord ? prevOnset : cursor;
          if (!isChord) {
            prevOnset = cursor;
            cursor += duration;
            maxCursor = Math.max(maxCursor, cursor);
          }
          const voice = textAt(c, 'voice') || '1';
          const written = pitchOf(c);
          const melodic = voice === '1' && !child(c, 'cue') && !child(c, 'rest') && written !== null && duration > 0;
          if (!melodic) {
            if (!isChord) chordBase = -1;
            break;
          }
          const event: RawEvent = { onset, duration, midi: written + chromatic, ...tieFlags(c), node: c };
          // A note starting where another voice-1 note starts (a chord, or voice-less notes overlapping
          // after <backup>) shares its onset, so it must share its NoteKey: keep only the top note.
          const same = isChord && chordBase >= 0 ? chordBase : events.findIndex((x) => Math.abs(x.onset - onset) < 1e-9);
          if (same >= 0) {
            if (event.midi > events[same].midi) events[same] = event;
            chordBase = same;
          } else {
            events.push(event);
            chordBase = events.length - 1;
          }
          break;
        }
        default:
          break;
      }
    }

    const nominal = (time.beats * 4) / time.beatType;
    measures.push({
      label: m.attrs.number ?? String(i + 1),
      length: maxCursor > 0 ? maxCursor : nominal,
      time,
      events: events.sort((a, b) => a.onset - b.onset),
      forwardRepeat,
      backwardTimes,
      ending: openEnding,
      endingStops,
    });
    if (endingStops) openEnding = null;
  });
  return measures;
}

type Visit = { index: number; pass: number };

/** Pass 2: the order measures are played in, with repeats and voltas unrolled. */
function unroll(measures: RawMeasure[]): Visit[] | null {
  const order: Visit[] = [];
  const visits = new Map<number, number>();
  const jumps = new Map<number, number>();
  let repeatStart = 0;
  let pass = 1;
  let jumpedTo = -1;
  let i = 0;
  while (i < measures.length) {
    if (order.length > MAX_UNROLLED_MEASURES) return null;
    const m = measures[i];
    if (m.forwardRepeat && jumpedTo !== i) {
      repeatStart = i;
      pass = 1;
    }
    jumpedTo = -1;
    if (m.ending && m.ending.length > 0 && !m.ending.includes(pass)) {
      i++;
      continue;
    }
    const v = visits.get(i) ?? 0;
    visits.set(i, v + 1);
    order.push({ index: i, pass: v });
    if (m.backwardTimes !== null) {
      const done = jumps.get(i) ?? 0;
      if (done < m.backwardTimes - 1) {
        jumps.set(i, done + 1);
        pass++;
        i = repeatStart;
        jumpedTo = repeatStart;
        continue;
      }
      jumps.delete(i);
      repeatStart = i + 1;
      pass = 1;
    } else if (m.ending && m.endingStops) {
      // The last ending of a volta group was played: the next repeat starts after it.
      repeatStart = i + 1;
      pass = 1;
    }
    i++;
  }
  return order;
}

/** Part 1 (the first `<score-part>` in the part-list, else the first `<part>`), when it has measures. */
function melodyPart(root: XmlNode): XmlNode | undefined {
  const firstPartId = at(root, 'part-list', 'score-part')?.attrs.id;
  const parts = childrenNamed(root, 'part');
  const part = parts.find((p) => firstPartId !== undefined && p.attrs.id === firstPartId) ?? parts[0];
  return part && childrenNamed(part, 'measure').length > 0 ? part : undefined;
}

type ReadScore = { part: XmlNode; measures: RawMeasure[]; order: Visit[] };

/** Part 1's measures and the order they are played in (shared by the notes and the measure timeline). */
function readScore(root: XmlNode): Result<ReadScore, AppError> {
  if (root.name !== 'score-partwise') return err(appError('import.badFile', `root <${root.name}> is not score-partwise`));
  const part = melodyPart(root);
  if (!part) return err(appError('import.badFile', 'no part with measures'));
  const measures = readMeasures(part);
  const order = unroll(measures);
  if (!order) return err(appError('import.badFile', 'repeats do not terminate'));
  return ok({ part, measures, order });
}

/** One unrolled bar on the ExpectedNote beat axis (transport, loops, metronome). */
export type TimelineBar = {
  /** Source measure (0-based), as in ExpectedNote.measureIndex. */
  measureIndex: number;
  /** MusicXML `number`, for UI text (AD-13). */
  measureLabel: string;
  /** How many times this measure was played before, as in ExpectedNote.passIndex. */
  passIndex: number;
  /** Quarter beats from the start of the song (unrolled). */
  startBeat: number;
  /** Actual length in quarter beats (a pickup is shorter than its signature). */
  lengthBeat: number;
  beats: number;
  beatType: number;
};

/**
 * The unrolled bars of part 1 in play order. Built from the same unroll as
 * the ExpectedNotes, so each note's `startBeat` is its bar's `startBeat` +
 * `beatInMeasure`. Loops are ranges of indices into this list.
 */
export function measureTimeline(root: XmlNode): Result<TimelineBar[], AppError> {
  const read = readScore(root);
  if (!read.ok) return read;
  const { measures, order } = read.value;
  const bars: TimelineBar[] = [];
  let offset = 0;
  for (const { index, pass } of order) {
    const m = measures[index];
    bars.push({
      measureIndex: index,
      measureLabel: m.label,
      passIndex: pass,
      startBeat: roundBeat(offset),
      lengthBeat: roundBeat(m.length),
      beats: m.time.beats,
      beatType: m.time.beatType,
    });
    offset += m.length;
  }
  return ok(bars);
}

/** Every ExpectedNote in play order, each with the `<note>` element that starts it (ties merged). */
function deriveNotes(root: XmlNode): Result<{ part: XmlNode; notes: { note: ParsedNote; node: XmlNode }[] }, AppError> {
  const read = readScore(root);
  if (!read.ok) return read;
  const { part, measures, order } = read.value;

  const notes: { note: ParsedNote; node: XmlNode }[] = [];
  const openTies = new Map<number, ParsedNote>();
  let offset = 0;
  for (const { index, pass } of order) {
    const m = measures[index];
    for (const e of m.events) {
      const startBeat = roundBeat(offset + e.onset);
      const open = openTies.get(e.midi);
      if (e.tieStop && open && Math.abs(open.startBeat + open.durationBeat - startBeat) < 1e-4) {
        open.durationBeat = roundBeat(open.durationBeat + e.duration);
        if (!e.tieStart) openTies.delete(e.midi);
        continue;
      }
      const beatInMeasure = roundBeat(e.onset);
      const note: ParsedNote = {
        noteKey: noteKeyOf(index, beatInMeasure, pass),
        measureIndex: index,
        measureLabel: m.label,
        beatInMeasure,
        startBeat,
        durationBeat: roundBeat(e.duration),
        passIndex: pass,
        midi: e.midi,
      };
      notes.push({ note, node: e.node });
      if (e.tieStart) openTies.set(e.midi, note);
      else openTies.delete(e.midi);
    }
    offset += m.length;
  }
  return ok({ part, notes });
}

/** A melody note as drawn once on the sheet: its pass-0 ExpectedNote and the `<note>` element that starts it. */
export type MelodySource = { node: XmlNode; measureIndex: number; beatInMeasure: number; midi: number };

/**
 * The `<note>` elements `parseScore` keeps (part 1, voice 1, top of a chord,
 * first note of a tie; no grace, cue or rest), each once: from the first pass
 * through its measure. `midi` is sounding, before `Score.transpose`.
 */
export function melodySources(root: XmlNode): Result<MelodySource[], AppError> {
  const derived = deriveNotes(root);
  if (!derived.ok) return derived;
  return ok(
    derived.value.notes
      .filter(({ note }) => note.passIndex === 0)
      .map(({ note, node }) => ({ node, measureIndex: note.measureIndex, beatInMeasure: note.beatInMeasure, midi: note.midi })),
  );
}

/**
 * Parses a score-partwise tree into its summary and its ExpectedNotes (sounding,
 * untransposed). Fails with `import.badFile` for anything that is not a
 * readable score-partwise, and `import.noMelody` when part 1 voice 1 has no notes.
 */
export function parseScore(root: XmlNode, fileName: string): Result<ParsedScore, AppError> {
  const derived = deriveNotes(root);
  if (!derived.ok) return derived;
  const { part } = derived.value;
  const notes = derived.value.notes.map((n) => n.note);
  if (notes.length === 0) return err(appError('import.noMelody', 'part 1 voice 1 has no notes'));

  const firstAttrs = descendants(part, 'attributes')[0];
  const fifths = Math.round(num(textAt(firstAttrs, 'key', 'fifths'), 0));
  const tempo = descendants(root, 'sound')
    .map((s) => num(s.attrs.tempo, NaN))
    .find((n) => n > 0);
  let lowestMidi = Infinity;
  let highestMidi = -Infinity;
  for (const n of notes) {
    lowestMidi = Math.min(lowestMidi, n.midi);
    highestMidi = Math.max(highestMidi, n.midi);
  }

  return ok({
    meta: {
      title: titleOf(root, fileName),
      keyFifths: Math.max(-7, Math.min(7, fifths)),
      timeSignature: parseTime(child(firstAttrs, 'time')) ?? DEFAULT_TIME_SIGNATURE,
      tempoBpm: tempo ?? DEFAULT_TEMPO_BPM,
      noteCount: notes.length,
      lowestMidi,
      highestMidi,
    },
    notes,
  });
}

/** A transposed copy (AD-5): only `midi` moves; keys and timing stay. */
export const transposeNotes = (notes: readonly ParsedNote[], k: number): ParsedNote[] =>
  notes.map((n) => ({ ...n, midi: n.midi + k }));

/** Binds parsed notes to a stored score under the cache key (scoreId, transpose, PARSER_VERSION). */
export const toExpectedNotes = (scoreId: string, transpose: number, notes: readonly ParsedNote[]): ExpectedNote[] =>
  transposeNotes(notes, transpose).map((n) => ({ ...n, scoreId, transpose, parserVersion: PARSER_VERSION }));
