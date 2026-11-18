/**
 * Generates the PWA icons in public/icons/ (no image tooling needed).
 *
 *   npm run icons
 *
 * Motif: a bamboo flute (accent-bamboo) with finger holes, on sky blue
 * (primary), using DESIGN.md colours. The output PNGs are committed.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'public/icons');

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const SKY = hex('#5BB4E5'); // colors.primary
const BAMBOO = hex('#C8962E'); // colors.accent-bamboo
const NODE = hex('#8F6A1F'); // darker bamboo node band
const INK = hex('#0B2A3C'); // colors.on-primary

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
  // Rounded-square background (full bleed when maskable).
  const r = maskable ? 0 : 0.22;
  const dx = Math.max(Math.abs(u - 0.5) - (0.5 - r), 0);
  const dy = Math.max(Math.abs(v - 0.5) - (0.5 - r), 0);
  if (!maskable && dx * dx + dy * dy > r * r) return null;

  // Flute along the diagonal, scaled into the maskable safe zone.
  const s = maskable ? 0.72 : 0.9;
  const x = (u - 0.5) / s;
  const y = (v - 0.5) / s;
  const along = (x - y) / Math.SQRT2; // −0.5..0.5 along the tube
  const across = (x + y) / Math.SQRT2;
  const half = 0.075;
  if (Math.abs(along) <= 0.4 && Math.abs(across) <= half) {
    const holes = [-0.22, -0.11, 0, 0.11, 0.22];
    for (const h of holes) {
      if ((along - h) ** 2 + across ** 2 <= 0.032 ** 2) return INK;
    }
    if (Math.abs(along + 0.33) < 0.012 || Math.abs(along - 0.33) < 0.012) return NODE;
    return BAMBOO;
  }
  // Rounded tube ends.
  for (const end of [-0.4, 0.4]) {
    if ((along - end) ** 2 + across ** 2 <= half ** 2) return BAMBOO;
  }
  return SKY;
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
