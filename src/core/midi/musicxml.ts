/**
 * A quantised melody line → MusicXML (CAP-4) that `parseScore` reads like any
 * imported file (AD-5): one part, one voice, sounding pitches, bar 1 at tick 0
 * (no pickup inference), rests in the gaps, ties across barlines.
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

/** Splits a length in divisions into notatable pieces, longest first. */
function pieces(length: number, divisions: number): Piece[] {
  const table = VALUES.map(([q, type, dots, triplet]) => ({ duration: q * divisions, type, dots, triplet })).filter(
    (v) => Math.abs(v.duration - Math.round(v.duration)) < 1e-9 && v.duration >= 1,
  );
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

function noteXml(body: string, p: Piece, tieStop: boolean, tieStart: boolean): string {
  const ties = `${tieStop ? '<tie type="stop"/>' : ''}${tieStart ? '<tie type="start"/>' : ''}`;
  const tied = `${tieStop ? '<tied type="stop"/>' : ''}${tieStart ? '<tied type="start"/>' : ''}`;
  return (
    `<note>${body}<duration>${p.duration}</duration>${ties}<voice>1</voice>` +
    (p.type ? `<type>${p.type}</type>` : '') +
    '<dot/>'.repeat(p.dots) +
    (p.triplet ? '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>' : '') +
    (tied ? `<notations>${tied}</notations>` : '') +
    '</note>'
  );
}

/** Smallest multiplier that makes a bar a whole number of divisions. */
function divisionScale(stepsPerQuarter: number, time: TimeSignature): number {
  for (let k = 1; k <= 64; k++) if ((time.beats * 4 * stepsPerQuarter * k) % time.beatType === 0) return k;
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
    let cursor = barStart;
    let notes = '';
    const rest = (len: number) => {
      for (const p of pieces(len, divisions)) notes += noteXml('<rest/>', p, false, false);
    };
    // Notes ending before this bar were written already; `next` is the first that may sound here.
    while (next < line.length && line[next].end <= barStart) next++;
    for (let i = next; i < line.length && line[i].start < barEnd; i++) {
      const e = line[i];
      const segStart = Math.max(e.start, barStart);
      const segEnd = Math.min(e.end, barEnd);
      if (segStart > cursor) rest(segStart - cursor);
      const ps = pieces(segEnd - segStart, divisions);
      ps.forEach((p, j) => {
        const tieStop = j > 0 || e.start < segStart;
        const tieStart = j < ps.length - 1 || e.end > segEnd;
        notes += noteXml(pitchXml(e.midi, keyFifths), p, tieStop, tieStart);
      });
      cursor = segEnd;
    }
    if (cursor === barStart) {
      notes = `<note><rest measure="yes"/><duration>${barLength}</duration><voice>1</voice></note>`;
    } else if (cursor < barEnd) {
      rest(barEnd - cursor);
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
