/**
 * The Gió Trúc mark (DESIGN.md → brand-lockup): a jade tile with a white
 * bamboo flute tilted −38° and a pale wind stroke. Same drawing as
 * public/favicon.svg, painted with tokens so it never carries raw hex.
 */
export function BrandTile({ size = 28 }: { size?: number }) {
  return (
    <svg className="brand-tile" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect className="brand-tile__bg" width="32" height="32" rx="8" />
      <g transform="rotate(-38 16 16)">
        <rect className="brand-tile__flute" x="4" y="13.3" width="24" height="5.4" rx="2.7" />
        <line className="brand-tile__node" x1="12.2" y1="13.6" x2="12.2" y2="18.4" strokeWidth="1.1" />
        <circle className="brand-tile__hole" cx="7.6" cy="16" r="1" />
        <circle className="brand-tile__hole" cx="16.2" cy="16" r="0.95" />
        <circle className="brand-tile__hole" cx="19.4" cy="16" r="0.95" />
        <circle className="brand-tile__hole" cx="22.6" cy="16" r="0.95" />
      </g>
      <path
        className="brand-tile__wind"
        d="M5.5 25.5c3.2-2.2 6-0.6 8.6-1.8 2.2-1 3-2.8 5.4-3"
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export type BrandLockupProps = {
  /** The wordmark, t('app.name') ("Gió Trúc"). */
  name: string;
  /** When given, the lockup is a link (the top bar links it to the Library). */
  href?: string;
};

/** Tile + wordmark with a 9px gap. */
export function BrandLockup({ name, href }: BrandLockupProps) {
  const body = (
    <>
      <BrandTile />
      <span className="brand-lockup__name">{name}</span>
    </>
  );
  return href ? (
    <a className="brand-lockup" href={href}>
      {body}
    </a>
  ) : (
    <span className="brand-lockup">{body}</span>
  );
}
