export type MidiSpan = { low: number; high: number };

export type RangeStripProps = {
  /** The instrument's playable range (MIDI), drawn as the jade-soft bar. */
  range: MidiSpan;
  /** The song's lowest and highest note (MIDI), drawn as the ink bar. */
  song: MidiSpan;
  /** Text on the range bar, already translated ("Tầm sáo của bạn · Rê – Mi"). */
  rangeLabel: string;
  /** Text on the song bar ("Bài này · Đô – La"). */
  songLabel: string;
  /** Name under a tick (a white key), already translated. */
  tickLabel: (midi: number) => string;
  /** Accessible description of the whole strip: the same range and out-of-range count as the text beside it. */
  label: string;
};

const WIDTH = 566;
const HEIGHT = 76;
const PAD = 10;
const BAR_H = 16;
const RANGE_Y = 8;
const SONG_Y = 32;
const TICK_Y = 56;
/** Rough width of one label character at 11px, to decide whether a label fits inside its bar. */
const CHAR_W = 6.2;
/** Below this many px between white keys only the C ticks are named. */
const MIN_LABEL_GAP = 26;
const WHITE = new Set([0, 2, 4, 5, 7, 9, 11]);

const isWhite = (midi: number): boolean => WHITE.has(((midi % 12) + 12) % 12);

type BarText = { x: number; anchor: 'start' | 'end'; inside: boolean };

/** Inside the bar when it fits, else just past its end (or before its start near the right edge). */
function textPlace(x0: number, x1: number, text: string): BarText {
  const w = text.length * CHAR_W;
  if (x1 - x0 >= w + 20) return { x: x0 + 10, anchor: 'start', inside: true };
  if (x1 + 6 + w <= WIDTH) return { x: x1 + 6, anchor: 'start', inside: false };
  return { x: Math.max(0, x0 - 6), anchor: 'end', inside: false };
}

/**
 * A range comparison strip (key-import mock): note-name ticks, the flute's
 * range as a jade-soft bar, the song's range as an ink bar, and the parts of
 * the song outside the range outlined with a dashed `feedback-wrong` frame (a
 * shape and a word elsewhere always come with it). Pure SVG; MIDI numbers in,
 * labels passed in, so the import preview, Settings and Tuner can share it.
 */
export function RangeStrip({ range, song, rangeLabel, songLabel, tickLabel, label }: RangeStripProps) {
  let lo = Math.min(range.low, song.low) - 1;
  let hi = Math.max(range.high, song.high) + 1;
  while (!isWhite(lo)) lo--;
  while (!isWhite(hi)) hi++;
  const x = (midi: number) => PAD + ((midi - lo) / Math.max(1, hi - lo)) * (WIDTH - 2 * PAD);
  const ticks: number[] = [];
  for (let m = lo; m <= hi; m++) if (isWhite(m)) ticks.push(m);
  const gap = (WIDTH - 2 * PAD) / Math.max(1, ticks.length - 1);
  const named = (m: number) => gap >= MIN_LABEL_GAP || ((m % 12) + 12) % 12 === 0;

  const bar = (s: MidiSpan) => ({ x0: x(s.low - 0.5), x1: x(s.high + 0.5) });
  const r = bar(range);
  const s = bar(song);
  const outside: MidiSpan[] = [];
  if (song.low < range.low) outside.push({ low: song.low, high: Math.min(song.high, range.low - 1) });
  if (song.high > range.high) outside.push({ low: Math.max(song.low, range.high + 1), high: song.high });
  const rText = textPlace(r.x0, r.x1, rangeLabel);
  const sText = textPlace(s.x0, s.x1, songLabel);

  return (
    <svg
      className="range-strip"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMinYMid meet"
      role="img"
      aria-label={label}
      data-testid="range-strip"
    >
      {ticks.map((m) => (
        <g key={m}>
          <line className="range-strip__tick" x1={x(m)} x2={x(m)} y1={TICK_Y} y2={TICK_Y + 4} />
          {named(m) && (
            <text className="range-strip__tick-label" x={x(m)} y={TICK_Y + 16} textAnchor="middle">
              {tickLabel(m)}
            </text>
          )}
        </g>
      ))}
      <rect className="range-strip__range" x={r.x0} y={RANGE_Y} width={r.x1 - r.x0} height={BAR_H} rx={BAR_H / 2} />
      <text
        className={rText.inside ? 'range-strip__range-label' : 'range-strip__label'}
        x={rText.x}
        y={RANGE_Y + 11.5}
        textAnchor={rText.anchor}
      >
        {rangeLabel}
      </text>
      <rect className="range-strip__song" x={s.x0} y={SONG_Y} width={s.x1 - s.x0} height={BAR_H} rx={BAR_H / 2} />
      <text
        className={sText.inside ? 'range-strip__song-label' : 'range-strip__label'}
        x={sText.x}
        y={SONG_Y + 11.5}
        textAnchor={sText.anchor}
      >
        {songLabel}
      </text>
      {outside.map((o) => {
        const b = bar(o);
        return (
          <rect
            key={o.low}
            className="range-strip__outside"
            data-testid="range-strip-outside"
            x={b.x0 - 4}
            y={SONG_Y - 2}
            width={b.x1 - b.x0 + 8}
            height={BAR_H + 4}
            rx={(BAR_H + 4) / 2}
          />
        );
      })}
    </svg>
  );
}
