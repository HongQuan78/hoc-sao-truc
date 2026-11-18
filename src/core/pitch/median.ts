import { MEDIAN_FRAMES, type PitchFrame } from './frame';

export type MedianFilter = {
  /**
   * Pushes the newest raw frame and returns the filtered frame for the centre
   * of the window (delay of `(size − 1) / 2` frames), or null while the window
   * is still filling. The returned frame keeps the centre frame's `t`, so the
   * median delay is already accounted for in the timestamp (AD-3).
   */
  push(frame: PitchFrame): PitchFrame | null;
  reset(): void;
  /** Delay in frames between the newest input and the returned frame. */
  readonly delayFrames: number;
};

/**
 * Centred median filter over `size` frames (odd). A frame stays unvoiced if
 * its own reading is unvoiced (gate, clarity and range decisions are never
 * overridden). A voiced centre takes the median pitch of the voiced frames in
 * the window, which removes momentary octave jumps. With an even number of
 * voiced frames the middle value nearer the centre's own reading is chosen,
 * so a two-frame window never averages across an octave.
 */
export function createMedianFilter(size: number = MEDIAN_FRAMES): MedianFilter {
  if (size < 1 || size % 2 === 0) throw new RangeError('median size must be odd');
  const ring: (PitchFrame | null)[] = new Array<PitchFrame | null>(size).fill(null);
  const voiced: PitchFrame[] = [];
  const delay = (size - 1) / 2;
  let head = 0; // index of the next write
  let count = 0;

  return {
    delayFrames: delay,
    reset() {
      ring.fill(null);
      head = 0;
      count = 0;
    },
    push(frame) {
      ring[head] = frame;
      head = (head + 1) % size;
      count++;
      if (count <= delay) return null;
      const centre = ring[(head - 1 - delay + size * 2) % size];
      if (!centre || centre.midi === null) return centre;

      voiced.length = 0;
      for (const f of ring) if (f && f.midi !== null) voiced.push(f);
      voiced.sort((a, b) => (a.midi as number) - (b.midi as number));
      const k = voiced.length;
      let pick: PitchFrame;
      if (k % 2 === 1) {
        pick = voiced[(k - 1) / 2];
      } else {
        const lo = voiced[k / 2 - 1];
        const hi = voiced[k / 2];
        const c = centre.midi;
        pick = Math.abs((lo.midi as number) - c) <= Math.abs((hi.midi as number) - c) ? lo : hi;
      }
      return { t: centre.t, hz: pick.hz, midi: pick.midi, clarity: centre.clarity, rms: centre.rms };
    },
  };
}
