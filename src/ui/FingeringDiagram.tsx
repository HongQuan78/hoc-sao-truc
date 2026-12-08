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
  /**
   * `sheet`: the inline drawing under a note on the staff (DESIGN.md → fingering-diagram:
   * a 5.4 × 1.55sp body, a node divider splitting the holes 3 + 3, 0.32sp holes),
   * drawn at `space` px per staff space. `size`, `numbers` and `marked` don't apply to it.
   */
  variant?: 'default' | 'sheet';
  /** Px per staff space for the sheet variant (10 at zoom 1). */
  space?: number;
  /** The note under the cursor (sheet variant): outline and covered holes in `primary`. */
  current?: boolean;
};

/** Sheet variant geometry in staff spaces (DESIGN.md → fingering-diagram, inline size). */
export const SHEET_DIAGRAM = {
  width: 5.4,
  height: 1.55,
  holeRadius: 0.32,
  /** Hole centres from the body's left edge: three per hand, either side of the node. */
  holeX: [0.63, 1.37, 2.11, 3.29, 4.03, 4.77],
} as const;

/** A hole's left half, filled for half-holing ([ASSUMPTION] DESIGN.md: only the left half). */
const leftHalf = (cx: number, cy: number, r: number) => `M${cx},${cy - r} A${r},${r} 0 0 0 ${cx},${cy + r} Z`;

/** The inline staff diagram: a bamboo body with a node and six holes, drawn in staff spaces. */
function SheetFingering({ holes, label, space = 10, current = false }: Pick<FingeringDiagramProps, 'holes' | 'label' | 'space' | 'current'>) {
  const { width, height, holeRadius: r, holeX } = SHEET_DIAGRAM;
  const sp = 10;
  const W = width * sp;
  const H = height * sp;
  const cy = H / 2;
  const scale = space / sp;
  return (
    <svg
      className={`fingering fingering--sheet${current ? ' fingering--current' : ''}`}
      width={W * scale}
      height={H * scale}
      viewBox={`-1 -1 ${W + 2} ${H + 2}`}
      role="img"
      aria-label={label}
      data-holes={holes.join(',')}
    >
      <rect className="fingering__body" x={0} y={0} width={W} height={H} rx={H / 2} />
      <line className="fingering__divider" x1={W / 2} y1={H * 0.1} x2={W / 2} y2={H * 0.9} />
      {holes.slice(0, holeX.length).map((h, i) => {
        const cx = holeX[i] * sp;
        return (
          <g key={i} data-hole={h}>
            {h === 'closed' ? (
              <circle className="fingering__hole fingering__hole--closed" cx={cx} cy={cy} r={r * sp} />
            ) : (
              <circle className="fingering__hole fingering__hole--open" cx={cx} cy={cy} r={r * sp} />
            )}
            {h === 'half' && <path className="fingering__half" d={leftHalf(cx, cy, r * sp)} />}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Horizontal bamboo fingering diagram (DESIGN.md → fingering-diagram), ported
 * from the UX prototype. Hole 1 is nearest the blow hole; filled = covered,
 * hollow = open, left half filled = half-holing; a `marked` hole gets a ring. The
 * holes split into two hands.
 */
export function FingeringDiagram({ holes, size = 14, label, numbers = false, marked = [], variant = 'default', space, current }: FingeringDiagramProps) {
  if (variant === 'sheet') return <SheetFingering holes={holes} label={label} space={space} current={current} />;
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
            {h === 'half' && <path className="fingering__half" d={leftHalf(cx, cy, r - 0.8)} />}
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
