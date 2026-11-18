/**
 * Harness: the ported McLeod detector vs. pitchy 4.1.0 on the same synthetic
 * windows (spine Deferred: "pitchy vs. the ported McLeod detector"). pitchy is a
 * devDependency used only here; it ships only if it measures better.
 *
 * Decision rule (story 2): McLeod is kept unless pitchy has a lower max error.
 */
import { PitchDetector } from 'pitchy';
import { describe, expect, it } from 'vitest';
import { DEFAULT_PITCH_CONFIG, detectFrame, MIN_CLARITY, WINDOW_SIZE } from './frame';
import { midiToHz } from './note-math';
import { FLUTE_HARMONICS, FLUTE_TEST_MIDIS, tone } from './test-signals';

type Case = { label: string; truthHz: number; sampleRate: number; buf: Float32Array };

function cases(): Case[] {
  const out: Case[] = [];
  for (const sampleRate of [44100, 48000]) {
    for (const midi of FLUTE_TEST_MIDIS) {
      for (const detune of [0, 17, -31, 44]) {
        const truthHz = midiToHz(midi + detune / 100);
        out.push({ label: 'pure', truthHz, sampleRate, buf: tone({ hz: truthHz, sampleRate, samples: WINDOW_SIZE }) });
      }
      const truthHz = midiToHz(midi);
      out.push({
        label: 'flute',
        truthHz,
        sampleRate,
        buf: tone({ hz: truthHz, sampleRate, samples: WINDOW_SIZE, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: midi }),
      });
    }
  }
  return out;
}

type Stats = { name: string; n: number; misses: number; maxCents: number; meanCents: number };

function stats(name: string, errors: (number | null)[]): Stats {
  const hits = errors.filter((e): e is number => e !== null).map(Math.abs);
  return {
    name,
    n: errors.length,
    misses: errors.length - hits.length,
    // A miss (no reading, or rejected by the 0.9 clarity rule) counts as an unbounded error.
    maxCents: hits.length < errors.length ? Infinity : Math.max(...hits),
    meanCents: hits.reduce((s, e) => s + e, 0) / Math.max(1, hits.length),
  };
}

const cents = (hz: number, truth: number) => 1200 * Math.log2(hz / truth);

describe('harness: McLeod port vs. pitchy', () => {
  it('prints the comparison and keeps McLeod unless pitchy has a lower max error', () => {
    const all = cases();
    const pitchy = PitchDetector.forFloat32Array(WINDOW_SIZE);
    pitchy.minVolumeDecibels = -60;

    const mcleodErr = all.map((c) => {
      const f = detectFrame(c.buf, c.sampleRate, 0, DEFAULT_PITCH_CONFIG);
      return f.hz === null ? null : cents(f.hz, c.truthHz);
    });
    const pitchyErr = all.map((c) => {
      const [hz, clarity] = pitchy.findPitch(c.buf, c.sampleRate);
      return hz > 0 && clarity > MIN_CLARITY ? cents(hz, c.truthHz) : null;
    });

    const rows = [stats('mcleod-port', mcleodErr), stats('pitchy-4.1.0', pitchyErr)];
    const fmt = (r: Stats) => ({
      detector: r.name,
      windows: r.n,
      misses: r.misses,
      maxCents: Number(r.maxCents.toFixed(3)),
      meanCents: Number(r.meanCents.toFixed(3)),
    });
    console.log('\nPitch harness (C4–C7, 44.1/48 kHz, pure ±detune + flute-like):');
    console.table(rows.map(fmt));

    const [mine, theirs] = rows;
    expect(mine.misses).toBe(0);
    expect(mine.maxCents).toBeLessThanOrEqual(5);
    // If this fails, pitchy measured better: switch per the spine's Deferred decision.
    expect(mine.maxCents).toBeLessThanOrEqual(theirs.maxCents);
  });
});
