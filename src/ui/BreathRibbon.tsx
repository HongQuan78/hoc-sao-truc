import type { Ref } from 'react';

export type BreathRibbonProps = {
  /** The ribbon root: the owner writes `data-idle` and `data-zone` on it per frame. */
  rootRef?: Ref<HTMLDivElement>;
  /** The bamboo-node marker: the owner writes `style.left` (0–100%) per frame. */
  markerRef?: Ref<HTMLDivElement>;
  /** Scale labels under the track, already formatted (e.g. −50 … +50). */
  scale?: readonly string[];
};

/**
 * Breath ribbon (DESIGN.md → breath-ribbon): a 56 px pill from −50 to +50c
 * with a green ±10c centre and amber shoulders to ±25c (no red zone). The
 * marker is moved by its owner through refs, never through React state
 * (AD-3), so the component is purely presentational and hidden from
 * assistive tech (the owner provides a live region instead).
 */
export function BreathRibbon({ rootRef, markerRef, scale }: BreathRibbonProps) {
  return (
    <div className="ribbon" ref={rootRef} aria-hidden="true" data-idle="true" data-zone="">
      <div className="ribbon__track">
        <div className="ribbon__near" />
        <div className="ribbon__in" />
        <div className="ribbon__centre" />
        <div className="ribbon__marker" ref={markerRef} style={{ left: '50%' }}>
          <svg width="18" height="50" viewBox="0 0 18 50">
            <rect x="7" y="4" width="4" height="42" rx="2" />
            <rect x="2" y="2" width="14" height="5" rx="2.5" />
            <rect x="2" y="43" width="14" height="5" rx="2.5" />
            <rect x="4" y="22.5" width="10" height="5" rx="2.5" />
          </svg>
        </div>
      </div>
      {scale && (
        <div className="ribbon__scale type-numeric">
          {scale.map((s, i) => (
            <span key={i}>{s}</span>
          ))}
        </div>
      )}
    </div>
  );
}
