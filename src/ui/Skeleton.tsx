import type { CSSProperties } from 'react';

export type SkeletonProps = {
  /** CSS width (default 100%). */
  width?: CSSProperties['width'];
  /** CSS height (default 1em). */
  height?: CSSProperties['height'];
  /** Corner radius; default rounded-xs. */
  radius?: CSSProperties['borderRadius'];
  className?: string;
};

/**
 * A grey block with a 1.4s shimmer (DESIGN.md → skeleton). Always
 * `aria-hidden`: the loading state is announced by `aria-busy` on its region.
 * The shimmer stops under `prefers-reduced-motion`.
 */
export function Skeleton({ width = '100%', height = '1em', radius, className }: SkeletonProps) {
  return (
    <span
      className={['skeleton', className].filter(Boolean).join(' ')}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

/**
 * The page skeleton shown while a screen's code loads: a headline, a lead
 * line and a row of four card blocks on the 12-column grid (the Library's
 * geometry, the most common landing page).
 */
export function PageSkeleton() {
  return (
    <div className="page-skeleton" aria-hidden="true" data-testid="page-skeleton">
      <Skeleton width="min(320px, 60%)" height="30px" />
      <Skeleton width="min(520px, 80%)" height="15px" />
      <div className="grid-12 page-skeleton__cards">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="page-skeleton__card">
            <Skeleton height="132px" radius="var(--rounded-xl) var(--rounded-xl) 0 0" />
            <div className="page-skeleton__card-body">
              <Skeleton width="70%" height="16px" />
              <Skeleton width="45%" height="13px" />
              <Skeleton height="34px" radius="var(--rounded-md)" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
