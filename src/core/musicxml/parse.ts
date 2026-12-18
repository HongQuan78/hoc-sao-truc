/**
 * MusicXML → ExpectedNote derivation (AD-5, AD-13). Pure: it reads an
 * `XmlNode` tree and never touches the DOM.
 *
 * Rules: part 1 (or a chosen part), voice 1, top note of a chord; ties merged into the first
 * note; grace notes, cue notes and rests skipped; `<backup>` / `<forward>`
 * move the time cursor; `<divisions>` changes are honoured; sounding midi =
 * written + `<transpose>` chromatic + 12·octave-change; repeats and voltas are
 * unrolled (D.C. / D.S. / coda are not). Beats are quarter notes.
 *
 * Tempo: every `<sound tempo>` / `<metronome>` mark of every part becomes a
 * step on the same unrolled beat axis (`tempoMap`).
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
export type ParsedNote = Omit<ExpectedNote, 'scoreId' | 'revision' | 'transpose' | 'parserVersion'>;

export type ScoreMeta = {
  title: string;
  /** Circle-of-fifths position from the first `<attributes>`, clamped to −7..7. */
  keyFifths: number;
  timeSignature: TimeSignature;
  /** Quarter-note BPM at the start: the first point of `tempoMap` (a late first mark also covers the beats before it). */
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
  /** Tempo marks in document order, `at` in quarter beats from the bar start (not yet clamped). */
  tempos: RawTempo[];
  /** The time cursor (quarter beats) and the divisions in force after the last child. */
  endCursor: number;
  endDivisions: number;
};

type RawTempo = { at: number; bpm: number };

/** Accepted quarter-note BPM range for a tempo mark; anything else is ignored. */
export const MIN_MARK_BPM = 20;
export const MAX_MARK_BPM = 400;

/** Note-type lengths in quarter beats, for `<beat-unit>`. */
const UNIT_QUARTERS: Record<string, number> = {
  maxima: 32,
  long: 16,
  breve: 8,
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625,
  '128th': 0.03125,
  '256th': 0.015625,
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

const validBpm = (bpm: number): number | null => (Number.isFinite(bpm) && bpm >= MIN_MARK_BPM && bpm <= MAX_MARK_BPM ? bpm : null);

/** Quarter BPM of a `<metronome>`: per-minute × dotted unit length (× 2 − 0.5^dots); null when unusable. */
function metronomeBpm(m: XmlNode): number | null {
  const units = childrenNamed(m, 'beat-unit');
  // Metric modulation (two beat-units) or a missing unit is not a playable tempo.
  if (units.length !== 1) return null;
  const unit = UNIT_QUARTERS[units[0].text.trim().toLowerCase()];
  if (unit === undefined) return null;
  const lead = /\d+(?:\.\d+)?/.exec(textAt(m, 'per-minute'));
  if (!lead) return null;
  const perMinute = Number(lead[0]);
  if (!(perMinute > 0)) return null;
  return validBpm(perMinute * unit * (2 - 0.5 ** childrenNamed(m, 'beat-unit-dot').length));
}

/** A `<sound>`'s own `<offset>` (divisions): it always affects playback. */
const soundOffset = (s: XmlNode): number => num(textAt(s, 'offset'), 0);

/**
 * The playback mark of a `<direction>`: its `<sound tempo>` wins over a
 * `<metronome>`. The direction's `<offset>` moves playback only with
 * `sound="yes"`; the `<sound>`'s own offset always does. Offset in divisions.
 */
function directionMark(d: XmlNode): { bpm: number; offset: number } | null {
  const dirOffsetNode = child(d, 'offset');
  const dirOffset = dirOffsetNode?.attrs.sound === 'yes' ? num(dirOffsetNode.text, 0) : 0;
  const soundNode = child(d, 'sound');
  const sound = validBpm(num(soundNode?.attrs.tempo, NaN));
  if (sound !== null && soundNode) return { bpm: sound, offset: dirOffset + soundOffset(soundNode) };
  for (const dt of childrenNamed(d, 'direction-type')) {
    const m = child(dt, 'metronome');
    const bpm = m ? metronomeBpm(m) : null;
    if (bpm !== null) return { bpm, offset: dirOffset };
  }
  return null;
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
    const tempos: RawTempo[] = [];

    for (const c of m.children) {
      switch (c.name) {
        case 'direction':
        case 'sound': {
          // A mark sits at the time cursor (+ its playback offset, in divisions).
          const bpm = c.name === 'sound' ? validBpm(num(c.attrs.tempo, NaN)) : null;
          const mark = c.name === 'direction' ? directionMark(c) : bpm !== null ? { bpm, offset: soundOffset(c) } : null;
          if (mark) tempos.push({ at: cursor + mark.offset / divisions, bpm: mark.bpm });
          break;
        }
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
      tempos,
      endCursor: cursor,
      endDivisions: divisions,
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

/**
 * The melody part, when it has measures: `partId` when given, else part 1
 * (the first `<score-part>` in the part-list, else the first `<part>`).
 */
function melodyPart(root: XmlNode, partId?: string): XmlNode | undefined {
  const parts = childrenNamed(root, 'part');
  const part =
    partId !== undefined
      ? parts.find((p) => p.attrs.id === partId)
      : (parts.find((p) => p.attrs.id !== undefined && p.attrs.id === at(root, 'part-list', 'score-part')?.attrs.id) ?? parts[0]);
  return part && childrenNamed(part, 'measure').length > 0 ? part : undefined;
}

type ReadScore = { part: XmlNode; measures: RawMeasure[]; order: Visit[] };

/** The melody part's measures and the order they are played in (shared by the notes and the measure timeline). */
function readScore(root: XmlNode, partId?: string): Result<ReadScore, AppError> {
  if (root.name !== 'score-partwise') return err(appError('import.badFile', `root <${root.name}> is not score-partwise`));
  const part = melodyPart(root, partId);
  if (!part) return err(appError('import.badFile', partId === undefined ? 'no part with measures' : `no part ${partId} with measures`));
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

/** A tempo step: from `beat` (quarter beats, unrolled) on, `bpm` quarter notes per minute at 100%. */
export type TempoPoint = { beat: number; bpm: number };

/**
 * The tempo map on the unrolled beat axis, built from the same unroll as the
 * notes. Marks come from every part (the melody part first: part `partId`,
 * default part 1), placed at their bar start + cursor (+ `<offset>`), clamped
 * into the bar, and emitted on every pass.
 * At one beat the later mark wins; points that do not change the tempo are
 * dropped; the first point always sits at beat 0 (a late first mark covers
 * the beats before it). Without marks: one point at `DEFAULT_TEMPO_BPM`.
 */
export function tempoMap(root: XmlNode, partId?: string): Result<TempoPoint[], AppError> {
  const read = readScore(root, partId);
  if (!read.ok) return read;
  const { part, measures, order } = read.value;
  // Marks per measure index: the melody part's, then each other part's (each read with its own divisions).
  const marks: RawTempo[][] = measures.map((m) => [...m.tempos]);
  for (const other of childrenNamed(root, 'part')) {
    if (other === part) continue;
    readMeasures(other).forEach((m, i) => {
      if (i < marks.length) marks[i].push(...m.tempos);
    });
  }

  const raw: TempoPoint[] = [];
  let offset = 0;
  for (const { index } of order) {
    const m = measures[index];
    const inBar = marks[index]
      .map((t, k) => ({ at: Math.min(Math.max(t.at, 0), m.length), bpm: t.bpm, k }))
      .sort((a, b) => a.at - b.at || a.k - b.k);
    for (const t of inBar) raw.push({ beat: roundBeat(offset + t.at), bpm: t.bpm });
    offset += m.length;
  }

  // At one beat the later mark wins.
  const byBeat: TempoPoint[] = [];
  for (const p of raw) {
    const last = byBeat[byBeat.length - 1];
    if (last && Math.abs(last.beat - p.beat) < 1e-9) byBeat[byBeat.length - 1] = p;
    else byBeat.push(p);
  }
  if (byBeat.length === 0) return ok([{ beat: 0, bpm: DEFAULT_TEMPO_BPM }]);
  const map: TempoPoint[] = [{ beat: 0, bpm: byBeat[0].bpm }];
  for (const p of byBeat.slice(1)) {
    if (p.bpm !== map[map.length - 1].bpm) map.push(p);
  }
  return ok(map);
}

/** Every ExpectedNote in play order, each with the `<note>` element that starts it (ties merged). */
function deriveNotes(
  root: XmlNode,
  partId?: string,
): Result<{ part: XmlNode; notes: { note: ParsedNote; node: XmlNode }[] }, AppError> {
  const read = readScore(root, partId);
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
 * untransposed), from part `partId` (default part 1). Fails with
 * `import.badFile` for anything that is not a readable score-partwise (or has
 * no such part), and `import.noMelody` when that part's voice 1 has no notes.
 */
export function parseScore(root: XmlNode, fileName: string, partId?: string): Result<ParsedScore, AppError> {
  const derived = deriveNotes(root, partId);
  if (!derived.ok) return derived;
  const { part } = derived.value;
  const notes = derived.value.notes.map((n) => n.note);
  if (notes.length === 0) return err(appError('import.noMelody', `part ${part.attrs.id ?? '1'} voice 1 has no notes`));

  const firstAttrs = descendants(part, 'attributes')[0];
  const fifths = Math.round(num(textAt(firstAttrs, 'key', 'fifths'), 0));
  const tempos = tempoMap(root, partId);
  if (!tempos.ok) return tempos;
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
      tempoBpm: tempos.value[0].bpm,
      noteCount: notes.length,
      lowestMidi,
      highestMidi,
    },
    notes,
  });
}

/** A part a melody can come from: its id and its `<part-name>` ('' when the file gives none). */
export type PartInfo = { id: string; name: string };

/**
 * The parts whose voice 1 has notes (the parts `parseScore` can read a melody
 * from), in part-list order; parts missing from the part-list follow in
 * document order. Empty for anything that is not a score-partwise.
 */
export function listParts(root: XmlNode): PartInfo[] {
  if (root.name !== 'score-partwise') return [];
  const names = new Map<string, string>();
  for (const sp of childrenNamed(child(root, 'part-list'), 'score-part')) {
    const id = sp.attrs.id;
    if (id !== undefined && !names.has(id)) names.set(id, textAt(sp, 'part-name'));
  }
  const present = childrenNamed(root, 'part')
    .map((p) => p.attrs.id)
    .filter((id): id is string => id !== undefined);
  const ids = [...[...names.keys()].filter((id) => present.includes(id)), ...present.filter((id) => !names.has(id))];
  return [...new Set(ids)]
    .filter((id) => {
      const d = deriveNotes(root, id);
      return d.ok && d.value.notes.length > 0;
    })
    .map((id) => ({ id, name: names.get(id) ?? '' }));
}

function cloneNode(node: XmlNode): XmlNode {
  return { name: node.name, attrs: { ...node.attrs }, children: node.children.map(cloneNode), text: node.text };
}

/**
 * A copy of the score with only part `partId` (Score stores one part per
 * import): the other `<score-part>`, every `<part-group>` and the other
 * `<part>` elements are removed; the kept ones keep their id and name, so the
 * parser and the render copy read it as part 1. The other parts' tempo marks
 * move into the kept part as `<sound tempo>` at the same beat, so the tempo
 * map stays the same. The input tree is not modified.
 */
export function keepOnlyPart(root: XmlNode, partId: string): Result<XmlNode, AppError> {
  if (root.name !== 'score-partwise') return err(appError('import.badFile', `root <${root.name}> is not score-partwise`));
  const parts = childrenNamed(root, 'part');
  const source = parts.find((p) => p.attrs.id === partId);
  if (!source) return err(appError('import.badFile', `no part ${partId}`));
  const kept = cloneNode(source);
  const measures = childrenNamed(kept, 'measure');

  // Carried marks go at the end of each kept measure, after its own marks (as in tempoMap's
  // order), with an offset back from the measure's final cursor, in the divisions in force there.
  const ends = readMeasures(kept);
  for (const other of parts) {
    if (other === source) continue;
    readMeasures(other).forEach((m, i) => {
      if (i >= measures.length) return;
      const { endCursor, endDivisions } = ends[i];
      for (const mark of m.tempos) {
        const offset = roundBeat((mark.at - endCursor) * endDivisions);
        const children: XmlNode[] = offset !== 0 ? [{ name: 'offset', attrs: {}, children: [], text: String(offset) }] : [];
        measures[i].children.push({ name: 'sound', attrs: { tempo: String(mark.bpm) }, children, text: '' });
      }
    });
  }

  const children: XmlNode[] = [];
  for (const c of root.children) {
    if (c.name === 'part') {
      if (c === source) children.push(kept);
    } else if (c.name === 'part-list') {
      const list = c.children.filter((x) => (x.name === 'score-part' ? x.attrs.id === partId : x.name !== 'part-group'));
      children.push({ name: c.name, attrs: { ...c.attrs }, children: list.map(cloneNode), text: c.text });
    } else {
      children.push(cloneNode(c));
    }
  }
  return ok({ name: root.name, attrs: { ...root.attrs }, children, text: root.text });
}

/** A transposed copy (AD-5): only `midi` moves; keys and timing stay. */
export const transposeNotes = (notes: readonly ParsedNote[], k: number): ParsedNote[] =>
  notes.map((n) => ({ ...n, midi: n.midi + k }));

/** Binds parsed notes to a stored score under the cache key (scoreId, revision, transpose, PARSER_VERSION). */
export const toExpectedNotes = (
  scoreId: string,
  revision: number,
  transpose: number,
  notes: readonly ParsedNote[],
): ExpectedNote[] =>
  transposeNotes(notes, transpose).map((n) => ({ ...n, scoreId, revision, transpose, parserVersion: PARSER_VERSION }));
