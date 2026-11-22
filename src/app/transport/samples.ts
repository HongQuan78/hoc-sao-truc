/**
 * The flute samples (University of Iowa MIS, non-vibrato mf; see
 * public/samples/flute/LICENSE.txt). Built once by
 * scripts/prep-flute-samples.mjs: C4..C7 every 3rd semitone, self-hosted and
 * precached (AD-10). Tone's Sampler pitch-shifts between them.
 */
const NAMES = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'];

export const SAMPLE_MIDIS: readonly number[] = Array.from({ length: 13 }, (_, i) => 60 + 3 * i);

/** File name of a sample, e.g. 63 → `Ds4.wav`. */
export const sampleFileOf = (midi: number): string => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}.wav`;

/** Same-origin sample URLs by midi number. */
export function sampleUrls(base: string = import.meta.env.BASE_URL): Record<number, string> {
  const root = base.endsWith('/') ? base : `${base}/`;
  return Object.fromEntries(SAMPLE_MIDIS.map((m) => [m, `${root}samples/flute/${sampleFileOf(m)}`]));
}
