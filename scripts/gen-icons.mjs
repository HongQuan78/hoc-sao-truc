/**
 * Generates the PWA icons in public/icons/ (no image tooling needed).
 *
 *   npm run icons
 *
 * Motif: the Gió Trúc logo tile from the direction C mockup (public/favicon.svg,
 * a 32-unit drawing): a jade tile (primary, radius 25%) with a white flute
 * tilted −38°, a jade node line and finger holes, and a mint wind stroke
 * (primary-tint). Maskable and apple variants are full-bleed jade with the
 * motif scaled into the 80% safe zone. The output PNGs are committed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const JADE = hex('#0F9D6B'); // colors.primary
const WHITE = hex('#FFFFFF'); // colors.on-primary
const MINT = hex('#BDF5DC'); // colors.primary-tint

// Geometry in the logo's 32-unit space (see public/favicon.svg).
const TILT = (-38 * Math.PI) / 180;
const COS = Math.cos(-TILT); // screen → flute frame undoes the −38° rotation
const SIN = Math.sin(-TILT);
const FLUTE = { x0: 4, x1: 28, cy: 16, r: 2.7 }; // rect x4 y13.3 w24 h5.4 rx2.7
const NODE = { x: 12.2, half: 0.55, y0: 13.6, y1: 18.4 }; // line, stroke-width 1.1
const HOLES = [
  [7.6, 1],
  [16.2, 0.95],
  [19.4, 0.95],
  [22.6, 0.95],
];
const WIND_HALF = 0.85; // stroke-width 1.7, round caps

/** Samples a cubic Bézier into points (excluding the start point). */
function cubic(p0, p1, p2, p3, steps) {
  const pts = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const m = 1 - t;
    pts.push([
      m * m * m * p0[0] + 3 * m * m * t * p1[0] + 3 * m * t * t * p2[0] + t * t * t * p3[0],
      m * m * m * p0[1] + 3 * m * m * t * p1[1] + 3 * m * t * t * p2[1] + t * t * t * p3[1],
    ]);
  }
  return pts;
}
// M5.5 25.5 c3.2-2.2 6-0.6 8.6-1.8 2.2-1 3-2.8 5.4-3
const WIND = [
  [5.5, 25.5],
  ...cubic([5.5, 25.5], [8.7, 23.3], [11.5, 24.9], [14.1, 23.7], 32),
  ...cubic([14.1, 23.7], [16.3, 22.7], [17.1, 20.9], [19.5, 20.7], 32),
];

function nearWind(x, y) {
  if (x < 4.5 || x > 20.5 || y < 19.7 || y > 26.5) return false;
  for (let i = 1; i < WIND.length; i++) {
    const [ax, ay] = WIND[i - 1];
    const [bx, by] = WIND[i];
    const vx = bx - ax;
    const vy = by - ay;
    const t = Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy)));
    const dx = x - (ax + t * vx);
    const dy = y - (ay + t * vy);
    if (dx * dx + dy * dy <= WIND_HALF * WIND_HALF) return true;
  }
  return false;
}

/** Motif colour at a point of the 32-unit logo space, painted in SVG order. */
function motif(x, y) {
  if (nearWind(x, y)) return MINT;
  const dx = x - 16;
  const dy = y - 16;
  const lx = 16 + dx * COS - dy * SIN;
  const ly = 16 + dx * SIN + dy * COS;
  const cx = Math.min(Math.max(lx, FLUTE.x0 + FLUTE.r), FLUTE.x1 - FLUTE.r);
  if ((lx - cx) ** 2 + (ly - FLUTE.cy) ** 2 > FLUTE.r * FLUTE.r) return JADE;
  for (const [hx, hr] of HOLES) {
    if ((lx - hx) ** 2 + (ly - FLUTE.cy) ** 2 <= hr * hr) return JADE;
  }
  if (Math.abs(lx - NODE.x) <= NODE.half && ly >= NODE.y0 && ly <= NODE.y1) return JADE;
  return WHITE;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Colour at unit coordinates (u, v in 0..1), or null for transparent. */
function shade(u, v, { maskable }) {
  // Jade tile with a 25% corner radius (full bleed when maskable).
  if (!maskable) {
    const r = 0.25;
    const dx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0);
    const dy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
    if (dx * dx + dy * dy > r * r) return null;
  }
  // The motif reaches ~15.0 units from the centre (the wind stroke's tail plus
  // its 0.85 round cap), so a 0.8 scale (~12.0) keeps it inside the maskable
  // 80% safe circle (radius 12.8).
  const s = maskable ? 0.8 : 1;
  return motif(16 + ((u - 0.5) * 32) / s, 16 + ((v - 0.5) * 32) / s);
}

function render(size, opts) {
  const ss = 4; // supersampling
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rr = 0, gg = 0, bb = 0, aa = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = shade((px + (sx + 0.5) / ss) / size, (py + (sy + 0.5) / ss) / size, opts);
          if (c) {
            rr += c[0];
            gg += c[1];
            bb += c[2];
            aa += 1;
          }
        }
      }
      const i = (py * size + px) * 4;
      if (aa) {
        buf[i] = Math.round(rr / aa);
        buf[i + 1] = Math.round(gg / aa);
        buf[i + 2] = Math.round(bb / aa);
      }
      buf[i + 3] = Math.round((aa / (ss * ss)) * 255);
    }
  }
  return png(size, buf);
}

mkdirSync(outDir, { recursive: true });
const outputs = [
  ['icon-192.png', 192, { maskable: false }],
  ['icon-512.png', 512, { maskable: false }],
  ['icon-maskable-512.png', 512, { maskable: true }],
  ['apple-touch-icon-180.png', 180, { maskable: true }],
];
for (const [name, size, opts] of outputs) {
  writeFileSync(resolve(outDir, name), render(size, opts));
  console.log(`icons: wrote public/icons/${name}`);
}
