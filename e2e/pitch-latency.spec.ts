/**
 * Pitch harness, end to end (story 2): Chromium's fake mic plays
 * src/test-fixtures/pitch/onset-tones.wav once (silence, then tones). The
 * hidden #/dev/pitch page starts the engine from a real click and exposes the
 * measured latency and per-note segments in data attributes.
 *
 * Latency = first voiced frame drawn on rAF (context time) − onset sample time
 *           + baseLatency + mic track latency  (spec Design Notes) — must be < 100 ms.
 * Accuracy = each WAV tone read at its true note, within ±5 cents.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

type Plan = { tones: { midi: number; hz: number; kind: string; startS: number }[] };
type Segment = { midi: number; frames: number; medianCents: number; maxAbsCents: number; t0: number };

const plan = JSON.parse(
  readFileSync(new URL('../src/test-fixtures/pitch/onset-tones.json', import.meta.url), 'utf8'),
) as Plan;

const LATENCY_LIMIT_MS = 100;
const CENTS_LIMIT = 5;
const ONSET_GAP_TOLERANCE_S = 0.06;

test('fake-mic WAV: latency < 100 ms and every tone within ±5 cents', async ({ page }) => {
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(`[page] ${m.text()}`);
  });
  await page.goto('/#/dev/pitch');
  await page.getByTestId('dev-pitch-start').click();
  await expect(page.getByTestId('dev-pitch-state')).toHaveAttribute('data-state', 'running', { timeout: 10_000 });
  await expect(page.getByTestId('dev-pitch-error')).toHaveCount(0);

  const harness = page.getByTestId('dev-pitch-harness');
  const read = async () => ({
    segments: JSON.parse((await harness.getAttribute('data-segments')) ?? '[]') as Segment[],
    latencies: JSON.parse((await harness.getAttribute('data-latencies')) ?? '[]') as number[],
  });

  await expect
    .poll(async () => (await read()).segments.length, { timeout: 30_000, message: 'all WAV tones detected' })
    .toBeGreaterThanOrEqual(plan.tones.length);

  const { segments, latencies } = await read();
  console.log('segments', JSON.stringify(segments));
  console.log('latencies (ms)', JSON.stringify(latencies));
  test.info().annotations.push(
    { type: 'latency-ms', description: latencies.join(', ') },
    { type: 'segments', description: segments.map((s) => `${s.midi}:${s.medianCents}c/max${s.maxAbsCents}c`).join(' ') },
  );

  // Accuracy rows: each tone at its true note (no octave errors, no extra notes), within ±5 cents.
  expect(segments.map((s) => s.midi)).toEqual(plan.tones.map((t) => t.midi));
  for (const s of segments) {
    expect(Math.abs(s.medianCents), `median cents of midi ${s.midi}`).toBeLessThanOrEqual(CENTS_LIMIT);
    expect(s.maxAbsCents, `max cents of midi ${s.midi}`).toBeLessThanOrEqual(CENTS_LIMIT);
  }

  // The segments must sit where the WAV puts the tones: a late graph connect that tagged an
  // onset mid-tone would shift a segment start and could fake a low latency.
  for (let i = 1; i < segments.length; i++) {
    const got = segments[i].t0 - segments[i - 1].t0;
    const want = plan.tones[i].startS - plan.tones[i - 1].startS;
    expect(Math.abs(got - want), `start gap before tone ${i}: ${got.toFixed(3)} s vs ${want.toFixed(3)} s`).toBeLessThanOrEqual(
      ONSET_GAP_TOLERANCE_S,
    );
  }

  // Latency row: exactly one measurement per tone onset, every one under the limit.
  expect(latencies).toHaveLength(plan.tones.length);
  for (const ms of latencies) {
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThan(LATENCY_LIMIT_MS);
  }
});
