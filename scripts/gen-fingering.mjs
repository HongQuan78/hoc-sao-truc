/**
 * Generates the PLACEHOLDER 6-hole fingering charts ("Bảng bấm tạm thời") in
 * src/content/fingering/, one JSON file per tông (AD-9). The app only ever
 * reads the JSON; replacing a chart means editing (or regenerating) content.
 *
 * Source: the UX prototype's relative 6-hole pattern (mockups/prototype.html,
 * section 4). Hole 1 is nearest the blow hole; 1 = covered, 0 = open, .5 = half.
 * Each chart covers every semitone from the lowest note (all holes covered)
 * up to two octaves above it: relative 0–24, 25 entries. Register is `base`
 * for 0–11, `high` for 12–23 and `high2` for 24 (2026-11-18 decision).
 *
 * Run: node scripts/gen-fingering.mjs
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'content', 'fingering');

/** Lowest note (all holes covered) as sounding MIDI, per tông. */
const LOWEST = { C: 72, D: 74, E: 76, F: 77, G: 67, A: 69, Bb: 70 };

const PATTERN = {
  0: [1, 1, 1, 1, 1, 1],
  1: [1, 1, 1, 1, 1, 0.5],
  2: [1, 1, 1, 1, 1, 0],
  3: [1, 1, 1, 1, 0.5, 0],
  4: [1, 1, 1, 1, 0, 0],
  5: [1, 1, 1, 0, 0, 0],
  6: [1, 1, 0.5, 0, 0, 0],
  7: [1, 1, 0, 0, 0, 0],
  8: [1, 0.5, 0, 0, 0, 0],
  9: [1, 0, 0, 0, 0, 0],
  10: [0, 1, 1, 0, 0, 0],
  11: [0, 0, 0, 0, 0, 0],
};

const STATE = { 1: 'closed', 0: 'open', 0.5: 'half' };

function nameKey(pattern) {
  const closed = pattern.filter((h) => h === 1).length;
  if (closed === pattern.length) return 'fingering.name.all';
  if (pattern.every((h) => h === 0)) return 'fingering.name.none';
  if (pattern.includes(0.5)) return 'fingering.name.coverHalf';
  // Covered holes that aren't a run from hole 1 are listed by number.
  const prefix = pattern.slice(0, closed).every((h) => h === 1);
  return prefix ? 'fingering.name.cover' : 'fingering.name.coverList';
}

mkdirSync(out, { recursive: true });
for (const [tong, lowest] of Object.entries(LOWEST)) {
  const entries = [];
  for (let rel = 0; rel <= 24; rel++) {
    const pattern = PATTERN[rel % 12];
    entries.push({
      midi: lowest + rel,
      holes: pattern.map((h) => STATE[h]),
      register: rel < 12 ? 'base' : rel < 24 ? 'high' : 'high2',
      nameKey: nameKey(pattern),
    });
  }
  const chart = { schemaVersion: 1, tong, holes: 6, placeholder: true, entries };
  const file = join(out, `${tong.toLowerCase()}-6.json`);
  writeFileSync(file, `${JSON.stringify(chart, null, 2)}\n`);
  console.log(`wrote ${file}`);
}
