/**
 * Writes the deterministic fake-mic fixture for the Playwright pitch harness
 * (spine Testing): src/test-fixtures/pitch/onset-tones.wav (+ .json with the
 * truth table). Silence first, then equal-tempered tones separated by silence.
 *
 * Usage: node scripts/gen-pitch-wav.mjs   (run by `npm run e2e`)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'src/test-fixtures/pitch');

const SAMPLE_RATE = 48000;
const LEAD_IN_S = 1.5; // the engine starts while this silence plays
const TONE_S = 0.8;
const GAP_S = 0.5;
const TAIL_S = 0.5;
const AMPLITUDE = 0.3;
const FADE_S = 0.003;
/** Harmonics 2–5 for the flute-like tones (same spectrum as the Vitest harness). */
const FLUTE = [0.45, 0.25, 0.12, 0.06];

/** midi + timbre; all within C4–C7 so the default acceptHz holds them. */
const PLAN = [
  { midi: 69, kind: 'pure' }, // A4 440
  { midi: 72, kind: 'flute' }, // C5
  { midi: 79, kind: 'flute' }, // G5
  { midi: 86, kind: 'flute' }, // D6
  { midi: 93, kind: 'pure' }, // A6
];

const midiToHz = (m) => 440 * 2 ** ((m - 69) / 12);

function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const totalS = LEAD_IN_S + PLAN.length * TONE_S + (PLAN.length - 1) * GAP_S + TAIL_S;
const total = Math.round(totalS * SAMPLE_RATE);
const pcm = new Float32Array(total);
const rand = seededRandom(20261118);
const tones = [];

let cursor = LEAD_IN_S;
for (const { midi, kind } of PLAN) {
  const hz = midiToHz(midi);
  const start = Math.round(cursor * SAMPLE_RATE);
  const n = Math.round(TONE_S * SAMPLE_RATE);
  const fade = Math.round(FADE_S * SAMPLE_RATE);
  const partials = kind === 'flute' ? [1, ...FLUTE] : [1];
  const norm = partials.reduce((s, a) => s + a, 0);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (let h = 0; h < partials.length; h++) v += partials[h] * Math.sin((2 * Math.PI * hz * (h + 1) * i) / SAMPLE_RATE);
    v /= norm;
    if (kind === 'flute') v += 0.01 * (rand() * 2 - 1);
    const env = Math.min(1, i / fade, (n - 1 - i) / fade);
    pcm[start + i] = AMPLITUDE * env * v;
  }
  tones.push({ midi, hz: Number(hz.toFixed(4)), kind, startS: Number((start / SAMPLE_RATE).toFixed(6)), durS: TONE_S });
  cursor += TONE_S + GAP_S;
}

// 16-bit PCM mono WAV.
const data = Buffer.alloc(total * 2);
for (let i = 0; i < total; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), i * 2);
const header = Buffer.alloc(44);
header.write('RIFF', 0);
header.writeUInt32LE(36 + data.length, 4);
header.write('WAVE', 8);
header.write('fmt ', 12);
header.writeUInt32LE(16, 16);
header.writeUInt16LE(1, 20); // PCM
header.writeUInt16LE(1, 22); // mono
header.writeUInt32LE(SAMPLE_RATE, 24);
header.writeUInt32LE(SAMPLE_RATE * 2, 28);
header.writeUInt16LE(2, 32);
header.writeUInt16LE(16, 34);
header.write('data', 36);
header.writeUInt32LE(data.length, 40);

mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'onset-tones.wav'), Buffer.concat([header, data]));
writeFileSync(
  resolve(outDir, 'onset-tones.json'),
  `${JSON.stringify({ sampleRate: SAMPLE_RATE, leadInS: LEAD_IN_S, a4Hz: 440, tones }, null, 2)}\n`,
);
console.log(`wrote src/test-fixtures/pitch/onset-tones.wav (${totalS.toFixed(1)} s, ${tones.length} tones)`);
