/**
 * Post-build gate (AD-10), run by `npm run check` after `vite build`:
 *   1. Initial JS (entry + modulepreloads in dist/index.html) ≤ 250 KB gzip.
 *   2. The service-worker precache totals ≤ 15 MB.
 *   3. No built asset loads anything from another origin.
 *   4. No built JS contains the e2e-only fake mic (`__fakePitch`).
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const dist = resolve(root, 'dist');

const INITIAL_JS_GZIP_LIMIT = 250 * 1024;
const PRECACHE_LIMIT = 15 * 1024 * 1024;

/**
 * URL strings that appear inside bundled library code but are never fetched:
 * XML namespaces (React DOM / SVG) and documentation links printed inside
 * library error/warning messages. The list is exact on purpose: any new
 * absolute URL fails the check until someone confirms it is inert.
 */
const INERT_URL_PREFIXES = [
  'http://www.w3.org/', // SVG / XHTML / MathML namespaces (react-dom)
  'https://www.w3.org/',
  'https://react.dev/errors/', // React minified-error decoder link
  'https://tinyurl.com/y2uuvskb', // Dexie: link in a console warning text
  'http://bit.ly/2kdckMn', // Dexie: link in an error message text
  'https://bit.ly/wb-precache', // Workbox: link in an error message text
  'https://stuk.github.io/jszip/documentation/howto/read_zip.html', // OSMD (JSZip): link in an error message text
  'https://github.com/0xfe/vexflow/issues/104', // OSMD (VexFlow): link in a console warning text
  'https://theremin.music.uiowa.edu/MIS.html', // samples/flute/LICENSE.txt: the sample source credit (plain text, never fetched)
];

const failures = [];
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

// ---- 1. Initial JS ----
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const initial = new Set();
for (const m of html.matchAll(/<script[^>]+type="module"[^>]+src="([^"]+)"/g)) initial.add(m[1]);
for (const m of html.matchAll(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+)"/g)) initial.add(m[1]);
if (initial.size === 0) failures.push('no entry script found in dist/index.html');
let initialGzip = 0;
for (const src of initial) {
  const file = join(dist, src.replace(/^\//, ''));
  const size = gzipSync(readFileSync(file)).length;
  initialGzip += size;
  console.log(`  initial  ${src}  ${kb(size)} gzip`);
}
console.log(`initial JS: ${kb(initialGzip)} gzip (limit ${kb(INITIAL_JS_GZIP_LIMIT)})`);
if (initialGzip > INITIAL_JS_GZIP_LIMIT) failures.push(`initial JS ${kb(initialGzip)} gzip exceeds ${kb(INITIAL_JS_GZIP_LIMIT)}`);

// ---- 2. Precache budget ----
const sw = readFileSync(join(dist, 'sw.js'), 'utf8');
const precached = [...sw.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
if (precached.length === 0) failures.push('no precache entries found in dist/sw.js');
let precacheBytes = 0;
for (const url of precached) {
  const file = join(dist, url.replace(/^\//, ''));
  try {
    precacheBytes += statSync(file).size;
  } catch {
    failures.push(`precache entry ${url} is missing from dist/`);
  }
}
console.log(`precache: ${precached.length} files, ${(precacheBytes / 1024 / 1024).toFixed(2)} MB (limit 15 MB)`);
if (precacheBytes > PRECACHE_LIMIT) failures.push(`precache ${precacheBytes} bytes exceeds 15 MB`);
for (const required of ['index.html', 'manifest.webmanifest']) {
  if (!precached.some((u) => u.replace(/^\//, '') === required)) failures.push(`${required} is not precached`);
}
if (!precached.some((u) => u.endsWith('.woff2'))) failures.push('Be Vietnam Pro woff2 files are not precached');
// AD-2/AD-10: the pitch AudioWorklet is a same-origin bundled chunk and must work offline.
const worklets = precached.filter((u) => /(^|\/)assets\/pitch-worklet-[^/]+\.js$/.test(u));
if (worklets.length !== 1) failures.push(`expected 1 precached pitch-worklet chunk, found ${worklets.length}`);
else console.log(`  worklet  ${worklets[0]} precached`);
if (initial.has(`/${worklets[0]}`) || [...initial].some((s) => s.includes('pitch-worklet'))) {
  failures.push('the pitch worklet must not be part of the initial JS');
}
// Story 7 (AD-10): the flute samples are precached within 2 MB, and Tone.js stays in its lazy chunk.
const SAMPLES_LIMIT = 2 * 1024 * 1024;
const samples = precached.filter((u) => /(^|\/)samples\/flute\/[^/]+\.wav$/.test(u));
let sampleBytes = 0;
for (const u of samples) {
  try {
    sampleBytes += statSync(join(dist, u.replace(/^\//, ''))).size;
  } catch {
    // already reported as a missing precache entry
  }
}
console.log(`  samples  ${samples.length} flute WAVs precached, ${kb(sampleBytes)} (limit ${kb(SAMPLES_LIMIT)})`);
if (samples.length === 0) failures.push('the flute samples (samples/flute/*.wav) are not precached');
if (sampleBytes > SAMPLES_LIMIT) failures.push(`flute samples ${kb(sampleBytes)} exceed ${kb(SAMPLES_LIMIT)}`);
const toneChunks = readdirSync(join(dist, 'assets')).filter((f) => /^tone-[^/]+\.js$/.test(f));
if (toneChunks.length === 0) failures.push('no lazy tone chunk found in dist/assets');
if ([...initial].some((src) => /(^|\/)tone-[^/]+\.js$/.test(src))) failures.push('Tone.js must not be part of the initial JS');
// Story 11 (CAP-4): @tonejs/midi loads only with the lazy Import dialog — never initially, never with Tone.js.
// `endOfTrackTicks` is a property name of @tonejs/midi's Track, kept verbatim by the minifier.
const MIDI_MARKER = 'endOfTrackTicks';
const midiChunks = readdirSync(join(dist, 'assets')).filter(
  (f) => extname(f) === '.js' && readFileSync(join(dist, 'assets', f), 'utf8').includes(MIDI_MARKER),
);
if (midiChunks.length === 0) failures.push(`no chunk contains @tonejs/midi (marker "${MIDI_MARKER}" not found)`);
for (const f of midiChunks) {
  if (initial.has(`/assets/${f}`)) failures.push(`@tonejs/midi (${f}) must not be part of the initial JS`);
  if (/^tone-/.test(f)) failures.push(`@tonejs/midi must not be bundled into the Tone.js chunk (${f})`);
}
if (midiChunks.length > 0) console.log(`  midi     @tonejs/midi in ${midiChunks.join(', ')}`);

// Offline reload of any hash route needs navigations served from the precached shell.
if (!/createHandlerBoundToURL\(\s*["']\/?index\.html["']\s*\)/.test(sw)) {
  failures.push('sw.js has no navigation fallback to the precached index.html (offline reload would fail)');
}

// ---- 3. Same-origin only ----
const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.webmanifest', '.json', '.svg', '.txt']);
const urlPattern = /(?:https?:)?\/\/[a-z0-9.-]+\.[a-z]{2,}[^\s"'`)]*/gi;
for (const file of walk(dist)) {
  if (!TEXT_EXT.has(extname(file))) continue;
  const rel = relative(dist, file).replace(/\\/g, '/');
  const text = readFileSync(file, 'utf8');
  for (const m of text.matchAll(urlPattern)) {
    const url = m[0];
    if (url.startsWith('//') && !/^\/\/[a-z0-9-]+\.[a-z0-9.-]+\//i.test(url)) continue; // comment-like "//foo.bar"
    if (INERT_URL_PREFIXES.some((p) => url.startsWith(p))) continue;
    // In JS, protocol-relative matches are almost always comments or regexes; only absolute URLs count.
    if (!/^https?:/i.test(url) && extname(file) === '.js') continue;
    failures.push(`${rel} references another origin: ${url.slice(0, 120)}`);
  }
}

// ---- 4. No e2e-only code (story 8): the scripted fake mic ships only in `vite build --mode e2e` ----
for (const file of walk(dist)) {
  if (!['.js', '.mjs'].includes(extname(file))) continue;
  if (readFileSync(file, 'utf8').includes('__fakePitch')) {
    failures.push(`${relative(dist, file).replace(/\\/g, '/')} contains the e2e fake mic (__fakePitch); build without --mode e2e`);
  }
}

if (failures.length) {
  console.error('\nbundle check FAILED:');
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log('bundle check passed');
