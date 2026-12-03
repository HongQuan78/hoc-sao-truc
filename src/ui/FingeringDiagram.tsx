import type { HoleState } from '../core/schemas';

export type FingeringDiagramProps = {
  holes: readonly HoleState[];
  /** Hole diameter (DESIGN.md): 10 inline under a note label, 14 on the tuner card, 20 in a sheet. */
  size?: 10 | 14 | 20;
  /** Accessible description, already translated (e.g. "Thế bấm: Bịt 3 lỗ"). */
  label: string;
  /** Print hole numbers under the holes. */
  numbers?: boolean;
  /** 0-based holes to circle with a ring (e.g. where a played fingering differs from the target). */
  marked?: readonly number[];
};

/**
 * Horizontal bamboo fingering diagram (DESIGN.md → fingering-diagram), ported
 * from the UX prototype. Hole 1 is nearest the blow hole; filled = covered,
 * hollow = open, half-filled = half-holing; a `marked` hole gets a ring. The
 * holes split into two hands.
 */
export function FingeringDiagram({ holes, size = 14, label, numbers = false, marked = [] }: FingeringDiagramProps) {
  const d = size;
  const r = d / 2;
  const gap = d * 1.85;
  const padL = d * 3.4;
  const handGap = d * 0.7;
  const split = Math.ceil(holes.length / 2);
  const numH = numbers ? 14 : 0;
  const W = Math.round(padL + gap * (holes.length - 1) + handGap + d * 2.2);
  const H = Math.round(d * 2.6 + numH);
  const bh = d * 1.9;
  const by = (d * 2.6 - bh) / 2;
  const cy = by + bh / 2;
  const nodeW = Math.max(3, d * 0.28);

  return (
    <svg
      className="fingering"
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={label}
      data-holes={holes.join(',')}
      data-marked={marked.length > 0 ? marked.join(',') : undefined}
    >
      <rect className="fingering__body" x={1} y={by} width={W - 2} height={bh} rx={bh / 2} />
      <rect className="fingering__node" x={d * 2.3} y={by - 1.5} width={nodeW} height={bh + 3} rx={1.5} />
      <rect className="fingering__node" x={W - d * 0.9} y={by - 1.5} width={nodeW} height={bh + 3} rx={1.5} />
      <ellipse className="fingering__mouth" cx={d * 1.25} cy={cy} rx={r * 0.95} ry={r * 0.7} />
      {holes.map((h, i) => {
        const cx = padL + i * gap + (i >= split ? handGap : 0) + r;
        return (
          <g key={i} data-hole={h}>
            {h === 'closed' ? (
              <circle className="fingering__hole fingering__hole--closed" cx={cx} cy={cy} r={r} />
            ) : (
              <circle className="fingering__hole fingering__hole--open" cx={cx} cy={cy} r={r - 0.8} />
            )}
            {h === 'half' && (
              <path
                className="fingering__half"
                d={`M${cx - r + 0.8},${cy} A${r - 0.8},${r - 0.8} 0 0 0 ${cx + r - 0.8},${cy} Z`}
              />
            )}
            {marked.includes(i) && <circle className="fingering__mark" cx={cx} cy={cy} r={r + Math.max(3, d * 0.22)} />}
            {numbers && (
              <text className="fingering__num" x={cx} y={H - 2} textAnchor="middle">
                {i + 1}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
