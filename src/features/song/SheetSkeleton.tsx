import { useT } from '../../app/i18n';
import { Skeleton } from '../../ui';

const SYSTEMS = 3;
const NOTES = 8;

/**
 * The Song sheet skeleton (DESIGN.md → Skeletons; EXPERIENCE.md → Song
 * loading): three systems, each a clef block, five staff lines and a row of
 * label and diagram pills, in the sheet's own geometry; the shimmer stops
 * under reduced motion. A spinner with "Đang chuẩn bị bản nhạc…" sits under it.
 */
export function SheetSkeleton() {
  const t = useT();
  return (
    <div className="sheet-skeleton" data-testid="sheet-skeleton">
      <div className="sheet-skeleton__systems" aria-hidden="true">
        {Array.from({ length: SYSTEMS }, (_, s) => (
          <div key={s} className="sheet-skeleton__system">
            <div className="sheet-skeleton__staff">
              <Skeleton className="sheet-skeleton__clef" width="22px" height="52px" />
              <div className="sheet-skeleton__lines">
                {[0, 1, 2, 3, 4].map((l) => (
                  <Skeleton key={l} height="1.5px" radius="0" />
                ))}
              </div>
            </div>
            <div className="sheet-skeleton__row">
              {Array.from({ length: NOTES }, (_, n) => (
                <Skeleton key={n} width="28px" height="10px" />
              ))}
            </div>
            <div className="sheet-skeleton__row">
              {Array.from({ length: NOTES }, (_, n) => (
                <Skeleton key={n} width="44px" height="14px" radius="var(--rounded-full)" />
              ))}
            </div>
          </div>
        ))}
      </div>
      <p className="sheet-skeleton__caption" role="status">
        <span className="spinner" aria-hidden="true" />
        {t('song.preparing')}
      </p>
    </div>
  );
}
