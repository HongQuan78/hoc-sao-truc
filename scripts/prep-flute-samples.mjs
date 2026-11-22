/**
 * Dev-time only (story 7): builds the flute samples in public/samples/flute/
 * from the University of Iowa Musical Instrument Samples (MIS), concert
 * flute, non-vibrato, mf. The app never fetches anything at runtime (AD-10):
 * the output WAVs are committed and precached.
 *
 *   node scripts/prep-flute-samples.mjs [--cache <dir>]
 *
 * The MIS files are chromatic runs (one AIFF per octave, notes separated by
 * silence). The script splits each run on silence, identifies every segment's
 * pitch by autocorrelation, keeps C4..C7 in steps of 3 semitones, trims each
 * to ~1.5 s with a fade-out and writes mono 22.05 kHz 16-bit WAV.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'samples', 'flute');
const cacheArg = process.argv.indexOf('--cache');
const cacheDir = cacheArg > 0 ? resolve(process.argv[cacheArg + 1]) : join(tmpdir(), 'flutepractice-iowa-mis');

const BASE = 'https://theremin.music.uiowa.edu/sound%20files/MIS/Woodwinds/flute/';
const SOURCES = ['B3B4', 'C5B5', 'C6B6', 'C7'].map((r) => `Flute.nonvib.mf.${r}.aiff`);

/** C4..C7, every 3rd semitone. */
export const SAMPLE_MIDIS = Array.from({ length: 13 }, (_, i) => 60 + 3 * i);
const OUT_RATE = 22050;
const KEEP_S = 1.5;
const FADE_S = 0.35;
const PRE_ROLL_S = 0.01;
const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];
export const sampleName = (midi) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

async function fetchCached(name) {
  mkdirSync(cacheDir, { recursive: true });
  const file = join(cacheDir, name);
  if (existsSync(file)) return readFileSync(file);
  const res = await fetch(BASE + name);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(file, buf);
  return buf;
}

/** 80-bit IEEE 754 extended (AIFF sample rate). */
function readExtended(buf, o) {
  const exp = ((buf[o] & 0x7f) << 8) | buf[o + 1];
  const hi = buf.readUInt32BE(o + 2);
  const lo = buf.readUInt32BE(o + 6);
  return (hi * 2 ** 32 + lo) * 2 ** (exp - 16383 - 63);
}

/** Uncompressed AIFF → mono Float32 samples. */
function readAiff(buf) {
  if (buf.toString('ascii', 0, 4) !== 'FORM' || buf.toString('ascii', 8, 12) !== 'AIFF') throw new Error('not AIFF');
  let channels = 0;
  let frames = 0;
  let bits = 0;
  let rate = 0;
  let data = null;
  for (let o = 12; o + 8 <= buf.length; ) {
    const id = buf.toString('ascii', o, o + 4);
    const size = buf.readUInt32BE(o + 4);
    const body = o + 8;
    if (id === 'COMM') {
      channels = buf.readUInt16BE(body);
      frames = buf.readUInt32BE(body + 2);
      bits = buf.readUInt16BE(body + 6);
      rate = readExtended(buf, body + 8);
    } else if (id === 'SSND') {
      const offset = buf.readUInt32BE(body);
      data = buf.subarray(body + 8 + offset, body + size);
    }
    o = body + size + (size % 2);
  }
  if (!data || bits !== 16) throw new Error(`unsupported AIFF (bits ${bits})`);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    let sum = 0;
    for (let c = 0; c < channels; c++) sum += data.readInt16BE((i * channels + c) * 2) / 32768;
    out[i] = sum / channels;
  }
  return { rate, samples: out };
}

/** Sounding regions: RMS over 20 ms windows above a threshold relative to the file's peak RMS. */
function segments(samples, rate) {
  const win = Math.round(rate * 0.02);
  const rms = [];
  for (let i = 0; i + win <= samples.length; i += win) {
    let s = 0;
    for (let j = i; j < i + win; j++) s += samples[j] * samples[j];
    rms.push(Math.sqrt(s / win));
  }
  const peak = Math.max(...rms);
  const on = peak * 0.08;
  const out = [];
  let start = -1;
  let quiet = 0;
  rms.forEach((r, k) => {
    if (r >= on) {
      if (start < 0) start = k;
      quiet = 0;
    } else if (start >= 0 && ++quiet >= 8) {
      const end = k - quiet + 1;
      if ((end - start) * 0.02 > 0.4) out.push({ start: start * win, end: end * win });
      start = -1;
      quiet = 0;
    }
  });
  if (start >= 0 && (rms.length - start) * 0.02 > 0.4) out.push({ start: start * win, end: rms.length * win });
  return out;
}

/** Fundamental (Hz) by normalised autocorrelation over a steady window. */
function pitchOf(samples, rate) {
  const n = Math.min(4096, samples.length);
  const x = samples.subarray(0, n);
  const minLag = Math.floor(rate / 2400);
  const maxLag = Math.floor(rate / 200);
  const r = new Float64Array(maxLag + 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    let e1 = 0;
    let e2 = 0;
    for (let i = 0; i + lag < n; i++) {
      s += x[i] * x[i + lag];
      e1 += x[i] * x[i];
      e2 += x[i + lag] * x[i + lag];
    }
    r[lag] = s / Math.sqrt(e1 * e2 || 1);
  }
  const best = Math.max(...r.subarray(minLag));
  // The first lag that comes close to the best peak avoids octave-down errors.
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    if (r[lag] > 0.9 * best && r[lag] >= r[lag - 1] && r[lag] >= r[lag + 1]) return rate / lag;
  }
  return NaN;
}

const midiOf = (hz) => Math.round(69 + 12 * Math.log2(hz / 440));

/** 2:1 decimation (44.1 → 22.05 kHz) with a short low-pass, or linear resampling otherwise. */
function resample(samples, rate) {
  if (Math.abs(rate - OUT_RATE * 2) < 1) {
    const out = new Float32Array(Math.floor(samples.length / 2));
    const k = [0.0625, 0.25, 0.375, 0.25, 0.0625];
    for (let i = 0; i < out.length; i++) {
      let s = 0;
      for (let j = 0; j < k.length; j++) s += k[j] * (samples[2 * i + j - 2] ?? 0);
      out[i] = s;
    }
    return out;
  }
  const ratio = rate / OUT_RATE;
  const out = new Float32Array(Math.floor(samples.length / ratio));
  for (let i = 0; i < out.length; i++) {
    const p = i * ratio;
    const a = Math.floor(p);
    out[i] = (samples[a] ?? 0) * (1 - (p - a)) + (samples[a + 1] ?? 0) * (p - a);
  }
  return out;
}

function wav16(samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0, 'ascii');
  buf.writeUInt32LE(36 + samples.length * 2, 4);
  buf.write('WAVEfmt ', 8, 'ascii');
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36, 'ascii');
  buf.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((s, i) => buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(s * 32767))), 44 + i * 2));
  return buf;
}

async function main() {
  const found = new Map();
  for (const name of SOURCES) {
    const { rate, samples } = readAiff(await fetchCached(name));
    for (const seg of segments(samples, rate)) {
      const steady = samples.subarray(seg.start + Math.round(rate * 0.25), seg.end);
      const midi = midiOf(pitchOf(steady, rate));
      if (!SAMPLE_MIDIS.includes(midi) || found.has(midi)) continue;
      found.set(midi, { rate, note: samples.subarray(Math.max(0, seg.start - Math.round(rate * PRE_ROLL_S)), seg.end) });
    }
  }
  const missing = SAMPLE_MIDIS.filter((m) => !found.has(m));
  if (missing.length) throw new Error(`no segment found for midi ${missing.join(', ')}`);

  mkdirSync(outDir, { recursive: true });
  let total = 0;
  for (const midi of SAMPLE_MIDIS) {
    const { rate, note } = found.get(midi);
    const mono = resample(note, rate).slice(0, Math.round(KEEP_S * OUT_RATE));
    let peak = 0;
    for (const s of mono) peak = Math.max(peak, Math.abs(s));
    const gain = peak > 0 ? 0.7 / peak : 1;
    const fade = Math.round(FADE_S * OUT_RATE);
    const fadeIn = Math.round(0.005 * OUT_RATE);
    for (let i = 0; i < mono.length; i++) {
      const tail = mono.length - i;
      const env = Math.min(1, i / fadeIn, tail / fade);
      mono[i] *= gain * env;
    }
    const file = join(outDir, `${sampleName(midi)}.wav`);
    const bytes = wav16(mono, OUT_RATE);
    writeFileSync(file, bytes);
    total += bytes.length;
    console.log(`  ${sampleName(midi).padEnd(4)} midi ${midi}  ${(bytes.length / 1024).toFixed(1)} KB`);
  }
  console.log(`wrote ${SAMPLE_MIDIS.length} samples, ${(total / 1024).toFixed(0)} KB total → ${outDir}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
