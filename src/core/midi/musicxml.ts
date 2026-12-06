/**
 * A quantised melody line → MusicXML (CAP-4) that `parseScore` reads like any
 * imported file (AD-5): one part, one voice, sounding pitches, bar 1 at tick 0
 * (no pickup inference), rests in the gaps, ties across barlines. Notes and
 * rests follow engraving rules that keep the beat visible (dotted beats in
 * compound meters, the middle of a 4/4 bar), and triplet groups get a bracket.
 */
import { DEFAULT_TIME_SIGNATURE } from '../musicxml';
import type { TimeSignature } from '../schemas';
import type { QuantisedNote } from './types';

export type MusicXmlInput = {
  notes: readonly QuantisedNote[];
  /** Grid steps per quarter note (the unit of `notes`). */
  stepsPerQuarter: number;
  keyFifths: number;
  time: TimeSignature;
  tempoBpm: number;
  title: string;
};

/** Note values in quarter beats, longest first: [quarters, type, dots, triplet]. */
const VALUES: readonly [number, string, number, boolean][] = [
  [4, 'whole', 0, false],
  [3, 'half', 1, false],
  [2, 'half', 0, false],
  [1.5, 'quarter', 1, false],
  [4 / 3, 'half', 0, true],
  [1, 'quarter', 0, false],
  [2 / 3, 'quarter', 0, true],
  [0.75, 'eighth', 1, false],
  [0.5, 'eighth', 0, false],
  [1 / 3, 'eighth', 0, true],
  [0.375, '16th', 1, false],
  [0.25, '16th', 0, false],
  [1 / 6, '16th', 0, true],
  [0.125, '32nd', 0, false],
  [1 / 12, '32nd', 0, true],
];

type Piece = { duration: number; type: string | null; dots: number; triplet: boolean };

const BEAT_TYPES = [1, 2, 4, 8, 16, 32];

/** A time signature the writer can bar (else 4/4). */
export function validTime(time: TimeSignature): TimeSignature {
  const ok = Number.isInteger(time.beats) && time.beats >= 1 && time.beats <= 32 && BEAT_TYPES.includes(time.beatType);
  return ok ? time : DEFAULT_TIME_SIGNATURE;
}

/**
 * Splits a length in divisions into notatable pieces, longest first (the
 * inside-a-beat fallback). `dots: false` for rests in simple meters; the
 * half-triplet only inside a quarter-triplet span.
 */
function pieces(length: number, divisions: number, { dots = true, halfTriplet = false } = {}): Piece[] {
  const table = VALUES.filter(([q, , d, triplet]) => (dots || d === 0) && (halfTriplet || !(triplet && q > 1)))
    .map(([q, type, d, triplet]) => ({ duration: q * divisions, type, dots: d, triplet }))
    .filter((v) => Math.abs(v.duration - Math.round(v.duration)) < 1e-9 && v.duration >= 1);
  const out: Piece[] = [];
  let left = length;
  while (left > 0) {
    const v = table.find((x) => Math.round(x.duration) <= left);
    if (!v) {
      out.push({ duration: left, type: null, dots: 0, triplet: false });
      break;
    }
    const d = Math.round(v.duration);
    out.push({ duration: d, type: v.type, dots: v.dots, triplet: v.triplet });
    left -= d;
  }
  return out;
}

const SHARP_SPELLING: readonly [string, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const FLAT_SPELLING: readonly [string, number][] = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];
/** C major (no accidentals): the common mixed spelling C♯, E♭, F♯, A♭, B♭. */
const NATURAL_SPELLING: readonly [string, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];

function pitchXml(midi: number, keyFifths: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const table = keyFifths > 0 ? SHARP_SPELLING : keyFifths < 0 ? FLAT_SPELLING : NATURAL_SPELLING;
  const [step, alter] = table[pc];
  const octave = Math.floor(midi / 12) - 1;
  return `<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octave}</octave></pitch>`;
}

const escapeXml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

type Tuplet = 'start' | 'stop' | 'both' | null;

/** One written note or rest of a bar, before serialising. */
type Entry = { body: string; piece: Piece; tieStop: boolean; tieStart: boolean; tuplet: Tuplet };

function noteXml({ body, piece: p, tieStop, tieStart, tuplet }: Entry): string {
  const ties = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`;
  const tied = `${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}`;
  const tup =
    (tuplet === 'start' || tuplet === 'both' ? '<tuplet type="start" bracket="yes"/>' : '') +
    (tuplet === 'stop' || tuplet === 'both' ? '<tuplet type="stop"/>' : '');
  const notations = tied + tup;
  return (
    `<note>${body}<duration>${p.duration}</duration>${ties}<voice>1</voice>` +
    (p.type ? `<type>${p.type}</type>` : '') +
    '<dot/>'.repeat(p.dots) +
    (p.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '') +
    (notations ? `<notations>${notations}</notations>` : '') +
    '</note>'
  );
}

/** Compound meters (6/8, 9/8, 12/8…) beat in dotted values. */
const isCompound = (time: TimeSignature): boolean => time.beats % 3 === 0 && time.beats > 3;

/** The beat in quarters: a dotted beat in compound meters, else one beat-type note. */
function beatQuarters(time: TimeSignature): number {
  return ((isCompound(time) ? 3 : 1) * 4) / time.beatType;
}

/** How one bar is engraved, all lengths in divisions. */
type Meter = {
  divisions: number;
  beat: number;
  compound: boolean;
  /** Four beats (4/4 or 12/8): the middle of the bar (2 beats) stays visible. */
  fourBeats: boolean;
  /** Quarter-triplet spans `[a, b)` of this bar, written whole across their middle beat. */
  spans: readonly [number, number][];
};

/** The longest single plain value allowed from beat position `s` within `[s, end)` (capped at `e`), or null. */
function onBeatValue(s: number, e: number, end: number, kind: 'note' | 'rest', m: Meter): Piece | null {
  const { beat: B, compound, fourBeats, divisions } = m;
  const mid = 2 * B;
  for (const [q, type, dots, triplet] of VALUES) {
    if (triplet) continue;
    const d = q * divisions;
    if (Math.abs(d - Math.round(d)) > 1e-9 || d > e - s || d < 1) continue;
    const crossesMid = fourBeats && s < mid && s + d > mid;
    let ok: boolean;
    if (kind === 'note') {
      ok = d % B === 0 || (!compound && d * 2 === 3 * B);
      if (ok && crossesMid) ok = s === 0 || (s === B && d === 2 * B && s + d === end);
    } else if (compound) {
      ok = d % B === 0 && !crossesMid;
    } else {
      ok = dots === 0 && d % B === 0 && (s === 0 || (fourBeats && s === mid)) && !crossesMid;
    }
    if (ok) return { duration: d, type, dots, triplet: false };
  }
  return null;
}

/**
 * Splits a bar-relative segment `[start, end)` so the beat stays visible: an
 * off-beat start runs to the next beat; from a beat, the longest allowed
 * single value (dotted beats, the 4/4 and 12/8 middle, rests stricter than notes);
 * quarter-triplet spans are written whole; anything else falls back to `pieces`.
 */
function splitSegment(start: number, end: number, kind: 'note' | 'rest', m: Meter): Piece[] {
  const { beat: B, divisions } = m;
  // Rests never take dotted values of part of a beat; whole dotted beats come from `onBeatValue`.
  const opts = { dots: kind === 'note' };
  const out: Piece[] = [];
  let s = start;
  while (s < end) {
    const span = m.spans.find(([a, b]) => s >= a && s < b);
    if (span) {
      const next = Math.min(end, span[1]);
      out.push(...pieces(next - s, divisions, { ...opts, halfTriplet: true }));
      s = next;
      continue;
    }
    const e = Math.min(end, m.spans.find(([a]) => a > s)?.[0] ?? end);
    if (s % B !== 0) {
      const next = Math.min(e, (Math.floor(s / B) + 1) * B);
      // Shortest first, so the leftover fills up to the half-beat before the beat.
      out.push(...pieces(next - s, divisions, opts).reverse());
      s = next;
      continue;
    }
    const v = onBeatValue(s, e, end, kind, m);
    if (v) {
      out.push(v);
      s += v.duration;
      continue;
    }
    const next = Math.min(e, s + B);
    out.push(...pieces(next - s, divisions, opts));
    s = next;
  }
  return out;
}

/**
 * The quarter-triplet spans of a 4/4 bar on a triplet grid: beats 1–2 or 3–4
 * when every boundary inside lies on the quarter-triplet grid and one is off the beat.
 */
function tripletSpans(boundaries: readonly number[], m: Omit<Meter, 'spans'>): [number, number][] {
  const third = (2 * m.beat) / 3;
  if (m.compound || !m.fourBeats || m.beat !== m.divisions || !Number.isInteger(third)) return [];
  const spans: [number, number][] = [];
  for (const a of [0, 2 * m.beat]) {
    const b = a + 2 * m.beat;
    const inner = boundaries.filter((x) => x > a && x < b);
    if (inner.length > 0 && inner.every((x) => (x - a) % third === 0) && inner.some((x) => x % m.beat !== 0)) {
      spans.push([a, b]);
    }
  }
  return spans;
}

/**
 * Marks tuplet brackets over a bar's entries: a triplet piece opens a group;
 * it closes at a quarter or beat position (not inside a quarter-triplet span),
 * before a non-triplet piece, or at the bar end (start and stop on one piece when alone).
 */
function markTuplets(entries: Entry[], m: Meter): void {
  let first = -1;
  let pos = 0;
  const close = (last: number) => {
    entries[first].tuplet = first === last ? 'both' : 'start';
    if (first !== last) entries[last].tuplet = 'stop';
    first = -1;
  };
  const closesAt = (p: number) =>
    (p % m.divisions === 0 || p % m.beat === 0) && !m.spans.some(([a, b]) => p > a && p < b);
  entries.forEach((entry, i) => {
    pos += entry.piece.duration;
    if (!entry.piece.triplet) {
      if (first >= 0) close(i - 1);
      return;
    }
    if (first < 0) first = i;
    if (closesAt(pos)) close(i);
  });
  if (first >= 0) close(entries.length - 1);
}

/** Smallest multiplier that makes a beat (and so a bar) a whole number of divisions. */
function divisionScale(stepsPerQuarter: number, time: TimeSignature): number {
  const beat = beatQuarters(time);
  for (let k = 1; k <= 64; k++) if (Number.isInteger(beat * stepsPerQuarter * k)) return k;
  return 64;
}

/** Writes the line as a score-partwise string. Overlaps are cut (the line should already be monophonic). */
export function toMusicXml(input: MusicXmlInput): string {
  const time = validTime(input.time);
  const keyFifths = Math.max(-7, Math.min(7, Math.round(input.keyFifths)));
  const steps = Math.max(1, Math.round(input.stepsPerQuarter));
  const k = divisionScale(steps, time);
  const divisions = steps * k;
  const barLength = (time.beats * 4 * divisions) / time.beatType;
  const compound = isCompound(time);
  const meter = {
    divisions,
    beat: Math.round(beatQuarters(time) * divisions),
    compound,
    fourBeats: compound ? time.beats === 12 : time.beats === 4,
  };

  const events = [...input.notes]
    .filter((n) => n.duration > 0)
    .sort((a, b) => a.start - b.start)
    .map((n) => ({ midi: n.midi, start: n.start * k, end: (n.start + n.duration) * k }));
  for (let i = 0; i + 1 < events.length; i++) events[i].end = Math.min(events[i].end, events[i + 1].start);
  const line = events.filter((e) => e.end > e.start);

  const lastEnd = line.length > 0 ? line[line.length - 1].end : 0;
  const barCount = Math.max(1, Math.ceil(lastEnd / barLength));
  const tempo = Math.round(input.tempoBpm * 100) / 100;

  const measures: string[] = [];
  let next = 0;
  for (let m = 0; m < barCount; m++) {
    const barStart = m * barLength;
    const barEnd = barStart + barLength;
    let body = '';
    if (m === 0) {
      body +=
        `<attributes><divisions>${divisions}</divisions><key><fifths>${keyFifths}</fifths></key>` +
        `<time><beats>${time.beats}</beats><beat-type>${time.beatType}</beat-type></time>` +
        '<clef><sign>G</sign><line>2</line></clef></attributes>' +
        `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${Math.round(tempo)}</per-minute></metronome></direction-type><sound tempo="${tempo}"/></direction>`;
    }
    // Notes ending before this bar were written already; `next` is the first that may sound here.
    while (next < line.length && line[next].end <= barStart) next++;
    let last = next;
    while (last < line.length && line[last].start < barEnd) last++;
    const inBar = line.slice(next, last).map((e) => ({ e, s: Math.max(e.start, barStart), t: Math.min(e.end, barEnd) }));
    const bm: Meter = { ...meter, spans: tripletSpans(inBar.flatMap(({ s, t }) => [s - barStart, t - barStart]), meter) };

    let cursor = barStart;
    const entries: Entry[] = [];
    const split = (from: number, to: number, kind: 'note' | 'rest') => splitSegment(from - barStart, to - barStart, kind, bm);
    const rest = (from: number, to: number) => {
      for (const piece of split(from, to, 'rest')) entries.push({ body: '<rest/>', piece, tieStop: false, tieStart: false, tuplet: null });
    };
    for (const { e, s: segStart, t: segEnd } of inBar) {
      if (segStart > cursor) rest(cursor, segStart);
      const ps = split(segStart, segEnd, 'note');
      const pitch = pitchXml(e.midi, keyFifths);
      ps.forEach((piece, j) => {
        const tieStop = j > 0 || e.start < segStart;
        const tieStart = j < ps.length - 1 || e.end > segEnd;
        entries.push({ body: pitch, piece, tieStop, tieStart, tuplet: null });
      });
      cursor = segEnd;
    }
    let notes: string;
    if (cursor === barStart) {
      notes = `<note><rest measure="yes"/><duration>${barLength}</duration><voice>1</voice></note>`;
    } else {
      if (cursor < barEnd) rest(cursor, barEnd);
      markTuplets(entries, bm);
      notes = entries.map(noteXml).join('');
    }
    measures.push(`<measure number="${m + 1}">${body}${notes}</measure>`);
  }

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="no"?>\n' +
    '<score-partwise version="4.0">' +
    `<work><work-title>${escapeXml(input.title)}</work-title></work>` +
    '<identification><encoding><software>FlutePractice MIDI import</software></encoding></identification>' +
    '<part-list><score-part id="P1"><part-name>Melody</part-name></score-part></part-list>' +
    `<part id="P1">${measures.join('')}</part></score-partwise>\n`
  );
}
