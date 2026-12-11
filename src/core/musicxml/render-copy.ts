/**
 * The sheet's render copy (AD-5): a derived MusicXML tree at sounding pitch,
 * with the learner's labels as lyrics under the melody notes. The stored
 * `Score.musicXml` is never touched; nothing here is persisted.
 *
 * Pure and string-agnostic: `labelFor` (from app/sheet) supplies the
 * translated line texts.
 */
import { appError, type AppError } from '../errors';
import { err, ok, type Result } from '../result';
import { melodySources } from './parse';
import { child, childrenNamed, textAt, type XmlNode } from './xml-node';

/**
 * The text of the placeholder lyric that reserves the fingering-diagram slot
 * under a note (app/sheet draws the diagram there; adapters/score hides the
 * text). The renderer lays it out like any label, so its spacing keeps the
 * diagrams apart. At the label size (13px) it is a little wider than the
 * diagram's 5.4sp.
 */
export const DIAGRAM_SLOT_TEXT = '_'.repeat(6);

/** Where a label goes: the melody note's pass-0 position and its sounding midi (after `Score.transpose`). */
export type LabelContext = { measureIndex: number; beatInMeasure: number; midi: number };

export type RenderCopyOptions = {
  /** `Score.transpose` in semitones, added on top of each part's `<transpose>`. */
  shift: number;
  /** The lyric lines under one melody note, top to bottom (line 1 = lyric number 1). */
  labelFor: (ctx: LabelContext) => readonly string[];
};

const STEP_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARP_SPELLING: readonly [string, number][] = [
  ['C', 0], ['C', 1], ['D', 0], ['D', 1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['G', 1], ['A', 0], ['A', 1], ['B', 0],
];
const FLAT_SPELLING: readonly [string, number][] = [
  ['C', 0], ['D', -1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['G', -1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0],
];

/** Elements that follow `<lyric>` inside a `<note>` (MusicXML order). */
const AFTER_LYRIC = new Set(['play', 'listen']);

const num = (s: string, fallback: number): number => {
  const n = s.trim() === '' ? NaN : Number(s);
  return Number.isFinite(n) ? n : fallback;
};

const leaf = (name: string, text: string): XmlNode => ({ name, attrs: {}, children: [], text });

function clone(node: XmlNode): XmlNode {
  return { name: node.name, attrs: { ...node.attrs }, children: node.children.map(clone), text: node.text };
}

/** A key signature moved by `semitones`, as a circle-of-fifths position in −5..+6. */
export function shiftFifths(fifths: number, semitones: number): number {
  const pos = (((fifths + 7 * semitones) % 12) + 12) % 12;
  return pos > 6 ? pos - 12 : pos;
}

/** `<pitch>` children for a midi number: sharps when `fifths ≥ 0`, flats otherwise. */
export function spellPitch(midi: number, fifths: number): XmlNode[] {
  const pc = ((midi % 12) + 12) % 12;
  const [step, alter] = (fifths >= 0 ? SHARP_SPELLING : FLAT_SPELLING)[pc];
  const octave = Math.floor(midi / 12) - 1;
  return [leaf('step', step), ...(alter !== 0 ? [leaf('alter', String(alter))] : []), leaf('octave', String(octave))];
}

function writtenMidi(pitch: XmlNode): number | null {
  const pc = STEP_PC[textAt(pitch, 'step').toUpperCase()];
  const octave = num(textAt(pitch, 'octave'), NaN);
  if (pc === undefined || !Number.isInteger(octave)) return null;
  return (octave + 1) * 12 + pc + Math.round(num(textAt(pitch, 'alter'), 0));
}

/**
 * Rewrites one part to sounding pitch in place: pitch = written + `<transpose>`
 * chromatic + 12·octave-change + `shift`; `<transpose>` is removed; when the
 * total moves, `<key><fifths>` moves with it and written accidentals are
 * dropped (the renderer works them out from the key). With a total of 0 the
 * pitches are left exactly as written.
 */
function toSounding(part: XmlNode, shift: number): void {
  let chromatic = 0;
  let fifths = 0;
  for (const measure of childrenNamed(part, 'measure')) {
    for (const c of measure.children) {
      if (c.name === 'attributes') {
        const tr = child(c, 'transpose');
        if (tr) chromatic = Math.round(num(textAt(tr, 'chromatic'), 0)) + 12 * Math.round(num(textAt(tr, 'octave-change'), 0));
        c.children = c.children.filter((x) => x.name !== 'transpose');
        const total = chromatic + shift;
        for (const key of childrenNamed(c, 'key')) {
          const f = child(key, 'fifths');
          if (!f) continue;
          const written = Math.round(num(f.text, 0));
          fifths = total !== 0 ? shiftFifths(written, total) : written;
          f.text = String(fifths);
        }
      } else if (c.name === 'note') {
        const total = chromatic + shift;
        const pitch = child(c, 'pitch');
        if (total === 0 || !pitch) continue;
        const midi = writtenMidi(pitch);
        if (midi === null) continue;
        pitch.children = spellPitch(midi + total, fifths);
        c.children = c.children.filter((x) => x.name !== 'accidental');
      }
    }
  }
}

/** Pads every part to the longest part's measure count (the renderer stops at the shortest part). */
function padParts(parts: XmlNode[]): void {
  const longest = Math.max(0, ...parts.map((p) => childrenNamed(p, 'measure').length));
  for (const part of parts) {
    const measures = childrenNamed(part, 'measure');
    for (let i = measures.length; i < longest; i++) part.children.push({ name: 'measure', attrs: { number: String(i + 1) }, children: [], text: '' });
  }
}

function addLyrics(note: XmlNode, lines: readonly string[]): void {
  const lyrics = lines.map(
    (text, i): XmlNode => ({ name: 'lyric', attrs: { number: String(i + 1) }, children: [leaf('syllabic', 'single'), leaf('text', text)], text: '' }),
  );
  const at = note.children.findIndex((c) => AFTER_LYRIC.has(c.name));
  if (at < 0) note.children.push(...lyrics);
  else note.children.splice(at, 0, ...lyrics);
}

/**
 * Builds the render copy of a stored score's tree: sounding pitch for every
 * part, existing lyrics removed, and `labelFor` lines as lyrics on the melody
 * notes `parseScore` keeps (each once). The input tree is not modified.
 */
export function buildRenderCopy(root: XmlNode, { shift, labelFor }: RenderCopyOptions): Result<XmlNode, AppError> {
  if (root.name !== 'score-partwise') return err(appError('sheet.render', `root <${root.name}> is not score-partwise`));
  const copy = clone(root);
  // Melody notes are found on the untouched copy, so they follow the parser's rules exactly.
  const melody = melodySources(copy);
  if (!melody.ok) return err(appError('sheet.render', melody.error.detail));

  const parts = childrenNamed(copy, 'part');
  for (const part of parts) {
    toSounding(part, shift);
    for (const measure of childrenNamed(part, 'measure')) {
      for (const note of childrenNamed(measure, 'note')) note.children = note.children.filter((c) => c.name !== 'lyric');
    }
  }
  padParts(parts);
  for (const m of melody.value) {
    const lines = labelFor({ measureIndex: m.measureIndex, beatInMeasure: m.beatInMeasure, midi: m.midi + shift });
    if (lines.length > 0) addLyrics(m.node, lines);
  }
  return ok(copy);
}

// ---- Serialisation ---------------------------------------------------------

const escapeText = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (s: string): string => escapeText(s).replace(/"/g, '&quot;');

function serializeNode(node: XmlNode, out: string[]): void {
  out.push('<', node.name);
  for (const [k, v] of Object.entries(node.attrs)) out.push(' ', k, '="', escapeAttr(v), '"');
  if (node.children.length === 0 && node.text === '') {
    out.push('/>');
    return;
  }
  out.push('>', escapeText(node.text));
  for (const c of node.children) serializeNode(c, out);
  out.push('</', node.name, '>');
}

/** An XmlNode tree as an XML document string (UTF-8 declaration, no DOCTYPE). */
export function serializeXml(root: XmlNode): string {
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>'];
  serializeNode(root, out);
  return out.join('');
}
