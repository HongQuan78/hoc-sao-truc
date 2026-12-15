import type { KeyboardEvent } from 'react';

export type MiniStaffNote = {
  /** Written MIDI (treble staff). */
  midi: number;
  /** Name under the note, already rendered; omitted when names are hidden. */
  name?: string;
  /** The note being asked for (jade primary "now" state). */
  current?: boolean;
  /** Feedback tone once answered (colour always pairs with a glyph or word elsewhere). */
  tone?: 'correct' | 'offpitch' | 'wrong' | 'octave';
  /** A black key on the lower letter with ♯ (default) or the upper letter with ♭. */
  spelling?: StaffSpelling;
};

export type StaffSpelling = 'sharp' | 'flat';

export type MiniStaffProps = {
  notes: readonly MiniStaffNote[];
  /** Accessible description of the whole staff, already translated. */
  label: string;
  /** Makes each note a button (e.g. to hear it); `noteLabel(i)` names it. */
  onNoteClick?: (index: number) => void;
  noteLabel?: (index: number) => string;
};

/** Diatonic letter index (C=0 … B=6) by pitch class: sharps on the lower letter, flats on the upper one. */
const SHARP_LETTER = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const FLAT_LETTER = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];
const BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
/** Diatonic index of E4, the bottom line. */
const E4 = 4 * 7 + 2;

const GAP = 12;
const TOP = 34;
const BOTTOM = TOP + 4 * GAP;
const CLEF_W = 44;
const NOTE_W = 52;
const NAME_Y = BOTTOM + 44;
const HEIGHT = NAME_Y + 10;
const CLEF = '\u{1D11E}';
const SHARP_SIGN = '♯';
const FLAT_SIGN = '♭';

/** Staff position: 0 = bottom line, 1 = first space, 2 = second line … */
export function staffPosition(midi: number, spelling: StaffSpelling = 'sharp'): number {
  const pc = ((midi % 12) + 12) % 12;
  return (Math.floor(midi / 12) - 1) * 7 + (spelling === 'flat' ? FLAT_LETTER : SHARP_LETTER)[pc] - E4;
}

/** The accidental drawn before a note, or null for a white key. */
export function accidentalOf(midi: number, spelling: StaffSpelling = 'sharp'): string | null {
  const pc = ((midi % 12) + 12) % 12;
  if (!BLACK[pc]) return null;
  return spelling === 'flat' ? FLAT_SIGN : SHARP_SIGN;
}

const yOf = (pos: number) => BOTTOM - (pos * GAP) / 2;

/** Ledger lines needed for a note at `pos` (below the staff from −2, above from 10). */
function ledgers(pos: number): number[] {
  const out: number[] = [];
  for (let p = -2; p >= pos; p -= 2) out.push(p);
  for (let p = 10; p <= pos; p += 2) out.push(p);
  return out;
}

/**
 * A small SVG treble staff for lessons (no OSMD): whole notes with optional
 * names underneath, tappable when `onNoteClick` is set. Ink follows the
 * theme's staff colour; the current note is the jade primary accent (DESIGN.md).
 */
export function MiniStaff({ notes, label, onNoteClick, noteLabel }: MiniStaffProps) {
  const width = CLEF_W + Math.max(1, notes.length) * NOTE_W + 8;
  const onKey = (i: number) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      onNoteClick?.(i);
    }
  };
  return (
    <svg className="mini-staff" viewBox={`0 0 ${width} ${HEIGHT}`} width={width} height={HEIGHT} role="group" aria-label={label} data-testid="mini-staff">
      {[0, 1, 2, 3, 4].map((k) => (
        <line key={k} className="mini-staff__line" x1={4} x2={width - 4} y1={TOP + k * GAP} y2={TOP + k * GAP} />
      ))}
      <text className="mini-staff__clef" x={6} y={BOTTOM + 8} aria-hidden="true">
        {CLEF}
      </text>
      {notes.map((n, i) => {
        const pos = staffPosition(n.midi, n.spelling);
        const cx = CLEF_W + i * NOTE_W + NOTE_W / 2;
        const cy = yOf(pos);
        const accidental = accidentalOf(n.midi, n.spelling);
        const cls = ['mini-staff__note', n.current ? 'mini-staff__note--current' : '', n.tone ? `mini-staff__note--${n.tone}` : '']
          .filter(Boolean)
          .join(' ');
        const interactive = !!onNoteClick;
        return (
          <g
            key={i}
            className={cls}
            data-midi={n.midi}
            data-current={n.current ? 'true' : undefined}
            role={interactive ? 'button' : undefined}
            tabIndex={interactive ? 0 : undefined}
            aria-label={interactive ? noteLabel?.(i) : undefined}
            onClick={interactive ? () => onNoteClick(i) : undefined}
            onKeyDown={interactive ? onKey(i) : undefined}
          >
            {interactive && <rect className="mini-staff__hit" x={cx - NOTE_W / 2 + 2} y={0} width={NOTE_W - 4} height={HEIGHT} rx={8} />}
            {ledgers(pos).map((p) => (
              <line key={p} className="mini-staff__line" x1={cx - 13} x2={cx + 13} y1={yOf(p)} y2={yOf(p)} />
            ))}
            {accidental && (
              <text className="mini-staff__accidental" x={cx - 22} y={cy + 5} aria-hidden="true" data-accidental={accidental}>
                {accidental}
              </text>
            )}
            <ellipse className="mini-staff__head" cx={cx} cy={cy} rx={8.5} ry={6} transform={`rotate(-18 ${cx} ${cy})`} />
            {n.name && (
              <text className="mini-staff__name" x={cx} y={NAME_Y} textAnchor="middle" data-testid="mini-staff-name">
                {n.name}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
