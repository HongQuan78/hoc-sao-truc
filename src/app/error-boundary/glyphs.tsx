/**
 * Hand-copied markup of the few ui/ glyphs that app/ screens draw (app/ may
 * not import ui/): the brand tile for the crash page's lockup bar and a few
 * 16px stroke icons. Keep them in step with ui/BrandLockup.tsx and ui/icons.tsx.
 */
import type { ReactNode } from 'react';

function Glyph({ children, size = 16 }: { children: ReactNode; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** ui/BrandLockup → BrandTile. */
export function BrandTileGlyph() {
  return (
    <svg className="brand-tile" width="28" height="28" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect className="brand-tile__bg" width="32" height="32" rx="8" />
      <g transform="rotate(-38 16 16)">
        <rect className="brand-tile__flute" x="4" y="13.3" width="24" height="5.4" rx="2.7" />
        <line className="brand-tile__node" x1="12.2" y1="13.6" x2="12.2" y2="18.4" strokeWidth="1.1" />
        <circle className="brand-tile__hole" cx="7.6" cy="16" r="1" />
        <circle className="brand-tile__hole" cx="16.2" cy="16" r="0.95" />
        <circle className="brand-tile__hole" cx="19.4" cy="16" r="0.95" />
        <circle className="brand-tile__hole" cx="22.6" cy="16" r="0.95" />
      </g>
      <path className="brand-tile__wind" d="M5.5 25.5c3.2-2.2 6-0.6 8.6-1.8 2.2-1 3-2.8 5.4-3" fill="none" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

/** ui/icons → AlertIcon. */
export function AlertGlyph({ size }: { size?: number }) {
  return (
    <Glyph size={size}>
      <path d="M10.3 4.2L2.7 17.5A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4" />
      <path d="M12 17h.01" />
    </Glyph>
  );
}

/** ui/icons → RefreshIcon. */
export function RefreshGlyph() {
  return (
    <Glyph>
      <path d="M20 5v5h-5" />
      <path d="M19.5 10A8 8 0 1 0 20 14" />
    </Glyph>
  );
}

/** ui/icons → LibraryIcon (a page of music). */
export function LibraryGlyph() {
  return (
    <Glyph>
      <path d="M9 18V5.5l11-2V16" />
      <circle cx="6.5" cy="18" r="2.5" />
      <circle cx="17.5" cy="16" r="2.5" />
    </Glyph>
  );
}

/** ui/icons → CopyIcon. */
export function CopyGlyph() {
  return (
    <Glyph>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6A1.5 1.5 0 0 0 14 4.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5" />
    </Glyph>
  );
}

/** ui/icons → CheckIcon. */
export function CheckGlyph() {
  return (
    <Glyph>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </Glyph>
  );
}

/** ui/icons → ShieldIcon (the data-is-safe reassurance). */
export function ShieldGlyph() {
  return (
    <Glyph>
      <path d="M12 3l7 3v5.5c0 4.4-3 8-7 9.5-4-1.5-7-5.1-7-9.5V6z" />
      <path d="M9 12l2 2 4-4" />
    </Glyph>
  );
}

/** ui/icons → ChevronIcon (disclosure). */
export function ChevronGlyph() {
  return (
    <Glyph>
      <path d="M6 9l6 6 6-6" />
    </Glyph>
  );
}

/** ui/icons → MicIcon. */
export function MicGlyph() {
  return (
    <Glyph size={20}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
    </Glyph>
  );
}

/** ui/icons → MicOffIcon (mic blocked). */
export function MicOffGlyph() {
  return (
    <Glyph size={20}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21" />
      <path d="M4 4l16 16" />
    </Glyph>
  );
}
