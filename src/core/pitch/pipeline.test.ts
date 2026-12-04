import { describe, expect, it } from 'vitest';
import { DEFAULT_PITCH_CONFIG, HOP_SIZE, WINDOW_SIZE, type PitchFrame } from './frame';
import { createMedianFilter } from './median';
import { centsOf, midiToHz } from './note-math';
import { createPitchPipeline } from './pipeline';
import { FLUTE_HARMONICS, seededRandom, tone, whiteNoise } from './test-signals';

const BLOCK = 128; // AudioWorklet render quantum

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** Runs a signal through the pipeline in render-quantum blocks, like the worklet does. */
function run(signal: Float32Array, sampleRate: number, config = DEFAULT_PITCH_CONFIG, startFrame = 0) {
  const frames: PitchFrame[] = [];
  const emitAt: number[] = [];
  let blockStart = 0;
  const p = createPitchPipeline(sampleRate, (f) => {
    frames.push(f);
    emitAt.push(blockStart);
  }, config);
  for (let i = 0; i < signal.length; i += BLOCK) {
    blockStart = startFrame + i;
    p.process(signal.subarray(i, Math.min(signal.length, i + BLOCK)), startFrame + i);
  }
  return { frames, emitAt, pipeline: p };
}

describe('pitch pipeline — flute-like stream (I/O matrix)', () => {
  for (const sampleRate of [44100, 48000]) {
    it(`harmonics 2–5 + 1 % noise at ${sampleRate} Hz: every voiced frame ≤ 5 cents, no octave jump`, () => {
      for (const midi of [60, 62, 67, 72, 74, 79, 84, 88, 91, 96]) {
        const signal = concat(
          new Float32Array(sampleRate / 4),
          tone({ hz: midiToHz(midi), sampleRate, samples: sampleRate / 2, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: midi }),
          new Float32Array(sampleRate / 4),
        );
        const { frames } = run(signal, sampleRate);
        const voiced = frames.filter((f) => f.midi !== null);
        expect(voiced.length, `midi ${midi}`).toBeGreaterThan(30);
        for (const f of voiced) {
          expect(Math.round(f.midi as number), `midi ${midi} at t=${f.t.toFixed(3)}`).toBe(midi);
          expect(Math.abs(centsOf(f.midi as number)), `midi ${midi}`).toBeLessThanOrEqual(5);
        }
      }
    });
  }

  it('silence below the gate yields frames with hz/midi null and rms set', () => {
    const signal = concat(new Float32Array(4096), tone({ hz: 440, sampleRate: 48000, samples: 8192, amplitude: 0.004 }));
    const { frames } = run(signal, 48000);
    expect(frames.length).toBeGreaterThan(5);
    for (const f of frames) {
      expect(f.hz).toBeNull();
      expect(f.midi).toBeNull();
      expect(typeof f.rms).toBe('number');
    }
    expect(frames.at(-1)?.rms).toBeGreaterThan(0);
  });

  it('breath noise above the gate never becomes a note', () => {
    const { frames } = run(whiteNoise(48000, 0.2, 3), 48000);
    expect(frames.every((f) => f.hz === null && f.rms > DEFAULT_PITCH_CONFIG.gateRms)).toBe(true);
  });

  it('configure({ a4Hz: 442 }) makes 442 Hz read midi ≈ 69.00', () => {
    const sr = 48000;
    const frames: PitchFrame[] = [];
    const p = createPitchPipeline(sr, (f) => frames.push(f));
    p.configure({ ...DEFAULT_PITCH_CONFIG, a4Hz: 442 });
    const sig = tone({ hz: 442, sampleRate: sr, samples: sr / 2 });
    for (let i = 0; i < sig.length; i += BLOCK) p.process(sig.subarray(i, i + BLOCK), i);
    const voiced = frames.filter((f) => f.midi !== null);
    expect(voiced.length).toBeGreaterThan(10);
    for (const f of voiced) expect(Math.abs((f.midi as number) - 69)).toBeLessThan(0.05);
  });
});

describe('pitch pipeline — timing (AD-3)', () => {
  it('emits one frame per hop, timestamped at the window centre minus the median delay', () => {
    const sr = 48000;
    const start = 96_000; // context sample index of the first block
    const { frames, emitAt } = run(tone({ hz: 440, sampleRate: sr, samples: sr }), sr, DEFAULT_PITCH_CONFIG, start);
    const delay = createMedianFilter().delayFrames;
    expect(delay).toBe(2);
    for (let k = 0; k < frames.length; k++) {
      // Window k ends at sample start + WINDOW + k·HOP; its centre is WINDOW/2 earlier.
      expect(frames[k].t).toBeCloseTo((start + WINDOW_SIZE / 2 + k * HOP_SIZE) / sr, 9);
      // It is emitted delay hops later: t = emit time − half a window − the median delay.
      const emitEnd = emitAt[k] + BLOCK;
      expect(frames[k].t).toBeCloseTo((emitEnd - WINDOW_SIZE / 2 - delay * HOP_SIZE) / sr, 9);
    }
    for (let k = 1; k < frames.length; k++) expect(frames[k].t - frames[k - 1].t).toBeCloseTo(HOP_SIZE / sr, 9);
  });

  it('tags the onset (first above-gate sample) for the latency harness and re-arms after quiet', () => {
    const sr = 48000;
    const onset1 = 24_000;
    const signal = concat(
      new Float32Array(onset1),
      tone({ hz: 660, sampleRate: sr, samples: sr / 2, phase: Math.PI / 2 }),
      new Float32Array(sr / 2),
      tone({ hz: 880, sampleRate: sr, samples: sr / 2, phase: Math.PI / 2 }),
    );
    const onset2 = onset1 + sr / 2 + sr / 2;
    const { frames } = run(signal, sr);
    const firstVoiced = frames.find((f) => f.midi !== null);
    expect(firstVoiced?.debug?.onsetT).toBeCloseTo(onset1 / sr, 6);
    expect(frames.some((f) => f.midi === null && f.debug?.onsetT === null)).toBe(true);
    const second = frames.find((f) => f.midi !== null && Math.round(f.midi) === 81);
    expect(second?.debug?.onsetT).toBeCloseTo(onset2 / sr, 6);
  });

  it('tags a sound that starts in the last samples of a hop at its exact first sample', () => {
    const sr = 48000;
    // Hops end at WINDOW + k·HOP; start the tone 3 samples before one ends (that hop's RMS stays below the gate).
    const onset = WINDOW_SIZE + 40 * HOP_SIZE - 3;
    const signal = concat(new Float32Array(onset), tone({ hz: 660, sampleRate: sr, samples: sr / 4, phase: Math.PI / 2 }));
    const { frames } = run(signal, sr);
    expect(frames.find((f) => f.midi !== null)?.debug?.onsetT).toBeCloseTo(onset / sr, 6);
  });

  it('a noise floor with peaks above gateRms (but RMS below it) never arms the onset', () => {
    const sr = 48000;
    const rand = seededRandom(11);
    const floor = new Float32Array(sr / 2).map(() => 0.016 * (rand() * 2 - 1)); // peaks ≈ 0.016, RMS ≈ 0.0092
    const toneStart = floor.length;
    const signal = concat(floor, tone({ hz: 660, sampleRate: sr, samples: sr / 4, phase: Math.PI / 2 }));
    const { frames } = run(signal, sr);
    // Frames emitted before the tone (emission is the window end plus the 2-hop median delay).
    const beforeTone = frames.filter((f) => f.t + (WINDOW_SIZE / 2 + 2 * HOP_SIZE) / sr < toneStart / sr);
    expect(beforeTone.length).toBeGreaterThan(10);
    expect(beforeTone.every((f) => f.debug?.onsetT === null)).toBe(true);
    // Once the tone arms it, the tag can be early only by a floor peak in the scanned span (≤ 2 hops ≈ 21 ms).
    const onsetT = frames.find((f) => f.midi !== null)?.debug?.onsetT as number;
    expect(onsetT).toBeLessThanOrEqual(toneStart / sr);
    expect(onsetT).toBeGreaterThanOrEqual((toneStart - 2 * HOP_SIZE) / sr);
  });
});

describe('pitch pipeline — reset and reconfigure', () => {
  const sr = 48000;
  const feed = (p: ReturnType<typeof createPitchPipeline>, sig: Float32Array, start: number) => {
    for (let i = 0; i < sig.length; i += BLOCK) p.process(sig.subarray(i, i + BLOCK), start + i);
  };

  it('reset() drops buffered audio, median history and the onset tag', () => {
    const frames: PitchFrame[] = [];
    const p = createPitchPipeline(sr, (f) => frames.push(f));
    feed(p, tone({ hz: 440, sampleRate: sr, samples: sr / 4 }), 0);
    expect(frames.at(-1)?.midi).not.toBeNull();
    p.reset();
    frames.length = 0;
    // After reset nothing is emitted until a fresh window and median window have filled.
    const restart = 10 * sr;
    feed(p, new Float32Array(WINDOW_SIZE + HOP_SIZE), restart);
    expect(frames).toHaveLength(0);
    feed(p, new Float32Array(HOP_SIZE), restart + WINDOW_SIZE + HOP_SIZE);
    expect(frames).toHaveLength(1);
    // The first frame is pure new silence: no stale pitch, no stale onset, timed from the restart.
    expect(frames[0]).toMatchObject({ hz: null, midi: null, rms: 0, debug: { onsetT: null } });
    expect(frames[0].t).toBeCloseTo((restart + WINDOW_SIZE / 2) / sr, 9);
  });

  it('configure() clears the median window so old-config frames are not mixed in', () => {
    const frames: PitchFrame[] = [];
    const p = createPitchPipeline(sr, (f) => frames.push(f));
    const sig = tone({ hz: 440, sampleRate: sr, samples: sr / 4 });
    feed(p, sig, 0);
    const before = frames.length;
    p.configure({ ...DEFAULT_PITCH_CONFIG, a4Hz: 442 });
    feed(p, tone({ hz: 440, sampleRate: sr, samples: 3 * HOP_SIZE }), sig.length);
    // Two hops refill the median (no output), the third emits; every output uses a4 = 442.
    const after = frames.slice(before);
    expect(after).toHaveLength(1);
    expect(after[0].midi).toBeCloseTo(69 + 12 * Math.log2(440 / 442), 2);
  });
});

describe('pitch pipeline — DC offset and gate changes (story 19)', () => {
  const sr = 48000;
  const withDc = (buf: Float32Array, dc: number) => buf.map((v) => v + dc);

  it('a flute-like stream with a DC offset (0.5× and 1× the amplitude) stays voiced and correct', () => {
    for (const ratio of [0.5, 1]) {
      for (const midi of [60, 67, 74, 84, 96]) {
        const signal = withDc(
          tone({ hz: midiToHz(midi), sampleRate: sr, samples: sr / 2, amplitude: 0.3, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: midi }),
          ratio * 0.3,
        );
        const { frames } = run(signal, sr);
        const voiced = frames.filter((f) => f.midi !== null);
        expect(voiced.length, `midi ${midi} dc ${ratio}`).toBeGreaterThan(30);
        for (const f of voiced) {
          expect(Math.round(f.midi as number), `midi ${midi} dc ${ratio}`).toBe(midi);
          expect(Math.abs(centsOf(f.midi as number)), `midi ${midi} dc ${ratio}`).toBeLessThanOrEqual(5);
        }
      }
    }
  });

  it('the gate is measured on the AC level: constant DC, or DC + a sub-gate tone, gives null frames and no onset tag', () => {
    const quiet = tone({ hz: 440, sampleRate: sr, samples: sr / 2, amplitude: 0.008 }); // RMS ≈ 0.0057
    for (const signal of [new Float32Array(sr / 2).fill(0.1), withDc(quiet, 0.1)]) {
      const { frames } = run(signal, sr);
      expect(frames.length).toBeGreaterThan(30);
      for (const f of frames) {
        expect(f.hz).toBeNull();
        expect(f.rms).toBeLessThan(DEFAULT_PITCH_CONFIG.gateRms);
        expect(f.debug?.onsetT).toBeNull();
      }
    }
  });

  it('a gate raised from 0.01 to 0.04 mid-stream turns a tone at rms ≈ 0.02 from voiced to null', () => {
    const frames: PitchFrame[] = [];
    const p = createPitchPipeline(sr, (f) => frames.push(f), { ...DEFAULT_PITCH_CONFIG, gateRms: 0.01 });
    const sig = tone({ hz: 440, sampleRate: sr, samples: sr, amplitude: 0.02 * Math.SQRT2 });
    const half = sig.length / 2;
    for (let i = 0; i < half; i += BLOCK) p.process(sig.subarray(i, i + BLOCK), i);
    const before = frames.splice(0);
    expect(before.length).toBeGreaterThan(30);
    expect(before.every((f) => f.midi !== null && Math.round(f.midi) === 69)).toBe(true);
    expect(before.at(-1)?.rms).toBeCloseTo(0.02, 3);

    p.configure({ ...DEFAULT_PITCH_CONFIG, gateRms: 0.04 });
    for (let i = half; i < sig.length; i += BLOCK) p.process(sig.subarray(i, i + BLOCK), i);
    expect(frames.length).toBeGreaterThan(30);
    for (const f of frames) {
      expect(f.hz).toBeNull();
      expect(f.midi).toBeNull();
      expect(f.rms).toBeCloseTo(0.02, 3);
    }
  });
});

describe('pitch pipeline — onset on top of a DC offset (story 19)', () => {
  it('a flute-like note starting on DC 0.1 is tagged at its true start (within the onset tolerance)', () => {
    const sr = 48000;
    const toneStart = 24_000;
    const signal = concat(
      new Float32Array(toneStart).fill(0.1),
      tone({ hz: midiToHz(69), sampleRate: sr, samples: sr / 2, harmonics: FLUTE_HARMONICS, noise: 0.01, seed: 5, phase: Math.PI / 2 }).map(
        (v) => v + 0.1,
      ),
    );
    const { frames } = run(signal, sr);
    const firstVoiced = frames.find((f) => f.midi !== null);
    expect(Math.round(firstVoiced?.midi as number)).toBe(69);
    const onsetT = firstVoiced?.debug?.onsetT;
    expect(onsetT).not.toBeNull();
    // Same tolerance as the noise-floor onset test: never late, at most two hops early.
    expect(onsetT as number).toBeLessThanOrEqual(toneStart / sr);
    expect(onsetT as number).toBeGreaterThanOrEqual((toneStart - 2 * HOP_SIZE) / sr);
  });
});
