/**
 * MIDI test fixtures written with the `@tonejs/midi` writer (test-only; the
 * app imports the library solely in adapters/score/midi-to-musicxml).
 */
import { Midi } from '@tonejs/midi';

/** [midi, startQuarter, lengthQuarter] */
export type FixtureNote = [number, number, number];

export type FixtureTrack = { name: string; channel?: number; instrument?: number; notes: FixtureNote[] };

export type FixtureSong = {
  ppq?: number;
  name?: string;
  tracks: FixtureTrack[];
  tempoBpm?: number;
  timeSignature?: [number, number];
  /** Key name as @tonejs/midi spells it (e.g. 'G', 'Bb'). */
  key?: string;
};

export function buildMidi(spec: FixtureSong): Uint8Array {
  const midi = new Midi();
  const ppq = spec.ppq ?? 480;
  midi.header.fromJSON({
    name: spec.name ?? '',
    ppq,
    meta: [],
    tempos: spec.tempoBpm ? [{ ticks: 0, bpm: spec.tempoBpm }] : [],
    timeSignatures: spec.timeSignature ? [{ ticks: 0, timeSignature: spec.timeSignature }] : [],
    keySignatures: spec.key ? [{ ticks: 0, key: spec.key, scale: 'major' }] : [],
  });
  for (const t of spec.tracks) {
    const track = midi.addTrack();
    track.name = t.name;
    track.channel = t.channel ?? 0;
    if (t.instrument !== undefined) track.instrument.number = t.instrument;
    for (const [m, start, len] of t.notes) {
      track.addNote({ midi: m, ticks: Math.round(start * ppq), durationTicks: Math.round(len * ppq) });
    }
  }
  return patchKeySignature(midi.toArray(), spec.key);
}

const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];

/**
 * The 2.0.28 writer stores the key-signature byte as index + 7 instead of the
 * signed fifths count, so real files never look like that: rewrite it as a
 * DAW would (FF 59 02 sf mi).
 */
function patchKeySignature(bytes: Uint8Array, key: string | undefined): Uint8Array {
  if (!key) return bytes;
  const fifths = KEYS.indexOf(key) - 7;
  for (let i = 0; i + 3 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x59 && bytes[i + 2] === 0x02) bytes[i + 3] = fifths & 0xff;
  }
  return bytes;
}

/** A melody (sáo range), a bass line and a drum track on channel 10. */
export const THREE_TRACKS: FixtureSong = {
  name: 'Ba bè',
  tempoBpm: 90,
  timeSignature: [3, 4],
  key: 'D',
  tracks: [
    {
      name: 'Bass',
      instrument: 32,
      notes: [
        [50, 0, 3],
        [45, 3, 3],
      ],
    },
    {
      name: 'Sáo',
      instrument: 73,
      notes: [
        [74, 0, 1],
        [76, 1, 1],
        [78, 2, 1],
        [79, 3, 2],
        [81, 5, 1],
      ],
    },
    {
      name: 'Drums',
      channel: 9,
      notes: [
        [36, 0, 0.5],
        [38, 1, 0.5],
      ],
    },
  ],
};
